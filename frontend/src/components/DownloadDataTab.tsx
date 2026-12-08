import React, { useEffect, useState, useMemo } from 'react';
import { format } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { 
  Download, 
  Calendar as CalendarIcon, 
  Clock, 
  User, 
  DollarSign, 
  Users, 
  Scissors, 
  CreditCard, 
  TrendingUp, 
  TrendingDown, 
  CheckCircle2, 
  XCircle, 
  Check, 
  X,
  Calculator,
  Zap,
  Building2,
  Boxes,
  ReceiptText,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  Filter,
  UserCheck,
  Award,
  BarChart3,
  ShoppingCart,
  Store as StoreIcon,
  FileSpreadsheet
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { useAppointments } from '@/contexts/AppointmentsContext';
import { useTally } from '@/contexts/TallyContext';
import { useStaff } from '@/contexts/StaffContext';
import { useServices } from '@/contexts/ServicesContext';
import { useCustomers } from '@/contexts/CustomersContext';
import { useInventory } from '@/contexts/InventoryContext';
import { useStore } from '@/contexts/StoreContext';
import { usePurchases } from '@/contexts/PurchasesContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getActiveShopIdSync, reportPersistenceError, subscribeToActiveShop } from '@/services/salonDataService';
import { StaffPerformanceWidget, type StaffPerformanceRow } from '@/components/dashboard/StaffPerformanceWidget';
import { CustomerRetentionWidget } from '@/components/dashboard/CustomerRetentionWidget';
import { BusinessSummaryWidget } from '@/components/dashboard/BusinessSummaryWidget';
import {
  fetchStaffExpenses,
  subscribeToStaffExpenses,
  type StaffDailyExpense,
} from '@/services/staffExpenseService';

import {businessDay,collectionDay,storeCollectionDay,sameBranch,allocateServices,recordedExpenses,csvRow,money,businessCalendarDate} from '@/utils/reporting';

interface ReportExpenseRow {
  id: string;
  expense_type: 'salary' | 'electricity' | 'rent' | 'material' | 'misc';
  reference_id: string;
  amount: number | string;
  quantity: number | string | null;
  expense_date: string;
  title: string;
  category: string;
  notes: string | null;
}

interface DownloadDataTabProps {
  enableStoreReport?: boolean;
  showSalonToggle?: boolean;
}

export function DownloadDataTab({ enableStoreReport = false, showSalonToggle = false }: DownloadDataTabProps = {}) {
  const { user } = useAuth();
  const [backupBusy, setBackupBusy] = useState(false);
  const fiscalYearStart = (() => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const year = Number(parts.find(part => part.type === 'year')?.value);
    const month = Number(parts.find(part => part.type === 'month')?.value);
    return month < 4 ? year - 1 : year;
  })();
  const [backupFiscalYearStart, setBackupFiscalYearStart] = useState(fiscalYearStart);

  const downloadFinancialYearBackup = async () => {
    if (!isSupabaseConfigured || backupBusy) return;
    setBackupBusy(true);
    try {
      const isAdmin = user?.role === 'ADMIN';
      const branchId = user?.shopId || activeShopId;
      if (!isAdmin && (!branchId || user?.role !== 'MANAGER')) throw new Error('A verified branch is required for this backup.');
      const { data, error } = isAdmin
        ? await supabase.rpc('export_financial_year_backup', { p_fiscal_year_start: backupFiscalYearStart })
        : await supabase.rpc('export_branch_financial_year_backup', { p_fiscal_year_start: backupFiscalYearStart, p_shop_id: branchId });
      if (error) throw error;
      if (!data || typeof data !== 'object' || !('tables' in data)) throw new Error('The backup response is incomplete.');
      const contents = JSON.stringify(data, null, 2);
      const checksum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contents));
      const sha256 = Array.from(new Uint8Array(checksum), byte => byte.toString(16).padStart(2, '0')).join('');
      const fileName = `applepai-${isAdmin ? 'all-branches' : `branch-${branchId}`}-financial-year-${backupFiscalYearStart}-${backupFiscalYearStart + 1}-backup.json`;
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (!isAdmin) {
        toast.success(`Branch financial-year backup downloaded: ${fileName}`);
        return;
      }
      const saved = window.confirm(`Check that ${fileName} was saved safely. Confirming registers this backup for the scheduled financial-year cleanup. Continue only after checking the file.`);
      if (!saved) {
        toast.warning('Backup was not confirmed. Annual cleanup remains blocked.');
        return;
      }
      const acknowledgement = await supabase.rpc('acknowledge_financial_year_backup', {
        p_fiscal_year_start: backupFiscalYearStart,
        p_sha256_hex: sha256,
        p_snapshot_at: data.generatedAt,
      });
      if (acknowledgement.error) throw acknowledgement.error;
      toast.success('Financial-year backup saved and registered for annual cleanup.');
    } catch (error) {
      reportPersistenceError('financial_year_backup', error);
      toast.error('Could not complete the financial-year backup. No cleanup was authorized.');
    } finally {
      setBackupBusy(false);
    }
  };
  // Report Mode: daily, monthly, or yearly
  const [reportMode, setReportMode] = useState<'daily' | 'monthly' | 'yearly'>('daily');

  // Daily Mode State
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(()=>businessCalendarDate());
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  // Monthly Mode State
  const currentDate = businessCalendarDate();
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState<string>(String(currentDate.getFullYear()));

  // Context Hooks
  const { appointments } = useAppointments();
  const { tallyItems } = useTally();
  const { employees } = useStaff();
  const { services } = useServices();
  const { customers } = useCustomers();
  const { orders: storeOrders } = useStore();
  const { purchases } = usePurchases();
  const [activeShopId, setActiveShopId] = useState(() => getActiveShopIdSync());
  const [expenseRows, setExpenseRows] = useState<ReportExpenseRow[]>([]);
  const [expenseScope,setExpenseScope]=useState('');
  const [reportCategory, setReportCategory] = useState<'salon' | 'store'>('salon');
  const [staffExpenses, setStaffExpenses] = useState<StaffDailyExpense[]>([]);
  const [staffExpensesReady, setStaffExpensesReady] = useState(false);
  const [selectedTallyStaffId, setSelectedTallyStaffId] = useState('');
  const expensePeriod = reportMode === 'yearly'
    ? { start: `${selectedYear}-01-01`, end: `${selectedYear}-12-01` }
    : {
        start: `${reportMode === 'daily' && selectedDate ? format(selectedDate, 'yyyy-MM') : `${selectedYear}-${selectedMonth}`}-01`,
        end: `${reportMode === 'daily' && selectedDate ? format(selectedDate, 'yyyy-MM') : `${selectedYear}-${selectedMonth}`}-01`,
      };
  const expectedExpenseScope=`${activeShopId}:${expensePeriod.start}:${expensePeriod.end}`;
  const reportYears = Array.from(
    { length: Math.max(4, currentDate.getFullYear() - 2024 + 2) },
    (_, index) => String(2024 + index),
  );

  useEffect(() => subscribeToActiveShop(setActiveShopId), []);

  useEffect(() => {
    if (!enableStoreReport || !isSupabaseConfigured) {
      setStaffExpenses([]);
      setStaffExpensesReady(!enableStoreReport);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setStaffExpensesReady(false);
      try {
        const rows = await fetchStaffExpenses(activeShopId);
        if (!cancelled) {
          setStaffExpenses(rows);
          setStaffExpensesReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          setStaffExpenses([]);
          setStaffExpensesReady(false);
          reportPersistenceError('public.staff_expenses:download_report_select', error);
        }
      }
    };

    void load();
    const unsubscribe = subscribeToStaffExpenses(() => void load());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeShopId, enableStoreReport]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false,loadVersion=0;
    const load = async () => {
      const version=++loadVersion;
      const { data, error } = await supabase
        .from('operational_expenses')
        .select('id, expense_type, reference_id, amount, quantity, expense_date, title, category, notes')
        .eq('shop_id', activeShopId)
        .gte('expense_month', expensePeriod.start)
        .lte('expense_month', expensePeriod.end);
      if (cancelled||version!==loadVersion) return;
      if (error) {
        setExpenseScope('');
        reportPersistenceError('public.operational_expenses:report_select', error);
        return;
      }
      setExpenseRows((data ?? []) as ReportExpenseRow[]); setExpenseScope(expectedExpenseScope);
    };
    void load();
    const refresh=()=>{void load();};window.addEventListener('focus',refresh);const timer=setInterval(refresh,60000);
    return () => { cancelled = true;window.removeEventListener('focus',refresh);clearInterval(timer); };
  }, [activeShopId, expensePeriod.start, expensePeriod.end, expectedExpenseScope]);

  // Time slots for daily schedule
  const timeSlots = [
    { display: "9-10 AM", start: "9:00 AM" },
    { display: "10-11 AM", start: "10:00 AM" },
    { display: "11-12 PM", start: "11:00 AM" },
    { display: "12-1 PM", start: "12:00 PM" },
    { display: "1-2 PM", start: "1:00 PM" },
    { display: "2-3 PM", start: "2:00 PM" },
    { display: "3-4 PM", start: "3:00 PM" },
    { display: "4-5 PM", start: "4:00 PM" },
    { display: "5-6 PM", start: "5:00 PM" },
    { display: "6-7 PM", start: "6:00 PM" },
    { display: "7-8 PM", start: "7:00 PM" },
    { display: "8-9 PM", start: "8:00 PM" },
    { display: "9-10 PM", start: "9:00 PM" },
    { display: "10-11 PM", start: "10:00 PM" },
    { display: "11-12 AM", start: "11:00 PM" }
  ];

  const formatTime = (time: string) => {
    if (time.includes('AM') || time.includes('PM')) return time;
    const [hours, minutes] = time.split(':').map(Number);
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${minutes.toString().padStart(2, '0')} ${period}`;
  };

  const getAppointmentForSlot = (staffId: string, timeSlot: string) => {
    if (!selectedDate) return null;
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    const formattedTimeSlot = formatTime(timeSlot);
    return appointments.find(apt => {
      if (apt.employeeId !== staffId || apt.date !== dateStr) return false;
      return formatTime(apt.time) === formattedTimeSlot;
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-500';
      case 'cancelled': return 'bg-red-500';
      case 'no-show': return 'bg-yellow-500';
      default: return 'bg-blue-500';
    }
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(price);
  };

  // Main Aggregated Data Calculation (Daily, Monthly, or Yearly)
  const filteredData = useMemo(() => {
    const periodKey = reportMode === 'daily'
      ? (selectedDate ? format(selectedDate, 'yyyy-MM-dd') : '')
      : reportMode === 'monthly'
        ? `${selectedYear}-${selectedMonth}`
        : selectedYear;

    const periodLabel = reportMode === 'daily'
      ? (selectedDate ? format(selectedDate, 'dd MMM yyyy') : 'No Date')
      : reportMode === 'monthly'
        ? `${new Date(Number(selectedYear), Number(selectedMonth) - 1).toLocaleString('default', { month: 'long' })} ${selectedYear}`
        : selectedYear;

    // Filter appointments
    const filteredAppointments = appointments.filter(appt => {
      if (!sameBranch(appt,activeShopId)) return false;
      if (!appt.date) return false;
      const apptDate = businessDay(appt.date);
      return reportMode === 'daily' ? apptDate === periodKey : apptDate.startsWith(periodKey);
    });

    // Filter tally transactions
    const filteredTransactions = tallyItems.filter(item => {
      if (!sameBranch(item,activeShopId)) return false;
      if (!item.date) return false;
      const itemDate = item.paymentStatus==='completed'?collectionDay(item):businessDay(item.date);
      return reportMode === 'daily' ? itemDate === periodKey : itemDate.startsWith(periodKey);
    });

    // Filter store product orders
    const filteredStoreOrders = storeOrders.filter(order => {
      if (Number(order.shopId) !== activeShopId) return false;
      const orderDate=order.paymentStatus==='completed'?storeCollectionDay(order):businessDay(order.orderDate);
      if(!orderDate)return false;
      return reportMode === 'daily' ? orderDate === periodKey : orderDate.startsWith(periodKey);
    });

    // Purchase invoices are exported as itemized records. Their expense impact is
    // sourced from operational_expenses so the profit/loss summary is not counted twice.
    const filteredPurchases = purchases.filter(purchase => {
      if (Number(purchase.shopId) !== activeShopId) return false;
      const purchaseDate = businessDay(purchase.purchaseDate);
      if (!purchaseDate) return false;
      return reportMode === 'daily' ? purchaseDate === periodKey : purchaseDate.startsWith(periodKey);
    });

    const workingStaff = employees.filter(emp => emp.available);

    // Booked services
    const bookedServices = filteredAppointments.flatMap(appt => 
      appt.serviceIds.map(id => ({
        id,
        name: services.find(s => s.id === id)?.name || 'Unknown Service',
        price: services.find(s => s.id === id)?.price || 0,
        duration: services.find(s => s.id === id)?.duration || 0
      }))
    );

    // Revenue calculations
    const completedTransactions = filteredTransactions.filter(tx => tx.paymentStatus === 'completed');
    const tallyRevenue = money(completedTransactions.reduce((sum, tx) => sum + money(tx.totalCost), 0));

    const completedStoreOrders = filteredStoreOrders.filter(o => o.paymentStatus === 'completed' && o.orderStatus !== 'cancelled' && !!storeCollectionDay(o));
    const storeRevenue = money(completedStoreOrders.reduce((sum, o) => sum + money(o.totalAmount), 0));

    // Billing records are the source of collected appointment revenue. Appointment
    // completion alone does not prove payment, and must not override billing.
    const totalRevenue = money(tallyRevenue + storeRevenue);

    const completedAppointments = filteredAppointments.filter(appt => appt.status === 'completed').length;
    const cancelledAppointments = filteredAppointments.filter(appt => appt.status === 'cancelled').length;

    const scopedExpenseRows=expenseScope===expectedExpenseScope?expenseRows:[];
    const expenseTotals=recordedExpenses(scopedExpenseRows,periodKey);
    const {salaries:expSalaries,electricity:expElectricity,shopRent:expShopRent,materialCost:expMaterial,miscCost:expMisc,totalExpenses}=expenseTotals;
    const relevantMiscExpenses=scopedExpenseRows.filter(row=>row.expense_type==='misc'&&businessDay(row.expense_date).startsWith(periodKey)).map(row=>({id:row.id,title:row.title,category:row.category,amount:Number(row.amount),date:row.expense_date,notes:row.notes||undefined}));
    const netRevenue = totalRevenue - totalExpenses;
    const profitMargin = totalRevenue > 0 ? ((netRevenue / totalRevenue) * 100).toFixed(1) : '0';

    // Analytics Breakdown
    const serviceRevenue: Record<string, number> = {};
    const paymentMethods: Record<string, number> = {};
    const staffPerformance: Record<string, { count: number; servicesCount: number; revenue: number }> = {};

    completedTransactions.forEach(tx => {
      allocateServices(tx).forEach(service => {
        serviceRevenue[service.name]=(serviceRevenue[service.name]||0)+service.revenue;
      });
      paymentMethods[tx.paymentMethod] = (paymentMethods[tx.paymentMethod] || 0) + 1;

      if (!staffPerformance[tx.staffName]) {
        staffPerformance[tx.staffName] = { count: 0, servicesCount: 0, revenue: 0 };
      }
      staffPerformance[tx.staffName].count += 1;
      staffPerformance[tx.staffName].servicesCount += allocateServices(tx).length;
      staffPerformance[tx.staffName].revenue += tx.totalCost;
    });

    const tallyRecords = filteredTransactions.map(tx => ({
      id: tx.id,
      date: tx.paymentStatus==='completed'?collectionDay(tx):businessDay(tx.date),
      time: tx.time,
      customerName: tx.customerName,
      staffName: tx.staffName,
      services: tx.services.map(s => s.name).join(', '),
      amount: tx.totalCost,
      paymentMethod: tx.paymentMethod,
      status: tx.paymentStatus
    }));

    // Daily Schedule Slots
    interface AppointmentSlot {
      time: string;
      appointments: Array<{
        time: string;
        customer: string;
        services: string;
        staff: string;
        status: string;
      }>;
      availableStaff: number;
    }

    const timeSlotsArr: AppointmentSlot[] = [];
    const startHour = 9;
    const endHour = 21;
    const targetDate = reportMode === 'daily' ? periodKey : `${selectedYear}-${selectedMonth}-01`;

    const rangeAppointments = filteredAppointments
      .filter(appt => appt.date && (reportMode === 'daily' ? appt.date === periodKey : appt.date.startsWith(periodKey)))
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

    const formatTimeRange = (hour: number) => {
      const startHour12 = hour % 12 || 12;
      const endHour12 = (hour + 1) % 12 || 12;
      const period = hour < 12 ? 'AM' : 'PM';
      const nextPeriod = (hour + 1) < 12 ? 'AM' : 'PM';
      return `${startHour12} ${period} - ${endHour12} ${nextPeriod}`;
    };

    const appointmentsByHour: Record<string, { timeRange: string, appointments: typeof rangeAppointments }> = {};
    for (let hour = startHour; hour < endHour; hour++) {
      const timeKey = `${hour.toString().padStart(2, '0')}:00`;
      appointmentsByHour[timeKey] = {
        timeRange: formatTimeRange(hour),
        appointments: []
      };
    }

    rangeAppointments.forEach(appt => {
      if (!appt.time) return;
      const hour = appt.time.split(':')[0];
      const timeKey = `${hour.padStart(2, '0')}:00`;
      if (appointmentsByHour[timeKey] !== undefined) {
        appointmentsByHour[timeKey].appointments.push(appt);
      }
    });

    Object.entries(appointmentsByHour).forEach(([timeKey, { timeRange, appointments: slotApps }]) => {
      const slotAppointments = slotApps.map(appt => {
        const customer = customers.find(c => c.id === appt.customerId);
        const customerName = appt.customerName || customer?.name || `Customer ${appt.customerId?.substring(0, 4) || 'N/A'}`;
        const appointmentTime = appt.time ? formatTime(appt.time) : '10:00 AM';
        const serviceNames = appt.serviceIds.map(id => services.find(s => s.id === id)?.name || 'Unknown Service').join(', ');
        const staff = employees.find(e => e.id === appt.employeeId);
        const staffName = staff?.name || 'Unassigned';

        return {
          time: appointmentTime,
          customer: customerName,
          services: serviceNames,
          staff: staffName,
          status: appt.status || 'scheduled'
        };
      });

      timeSlotsArr.push({
        time: timeRange,
        appointments: slotAppointments,
        availableStaff: Math.max(0,workingStaff.length-new Set(slotApps.filter(a=>a.status!=='cancelled').map(a=>a.employeeId)).size)
      });
    });

    return {
      periodKey,
      periodLabel,
      appointments: filteredAppointments,
      transactions: filteredTransactions,
      storeOrders: filteredStoreOrders,
      purchases: filteredPurchases,
      staff: workingStaff,
      services: [...new Map(bookedServices.map(item => [item.id, item])).values()],
      expensesBreakdown: {
        salaries: expSalaries,
        electricity: expElectricity,
        shopRent: expShopRent,
        materialCost: expMaterial,
        miscCost: expMisc,
        totalExpenses,
        netRevenue,
        profitMargin,
        miscList: relevantMiscExpenses
      },
      stats: {
        totalAppointments: filteredAppointments.length,
        completedAppointments,
        cancelledAppointments,
        totalRevenue,
        tallyRevenue,
        storeRevenue,
        totalTransactions: completedTransactions.length + completedStoreOrders.length,
        staffCount: workingStaff.length,
        uniqueServices: [...new Set(bookedServices.map(s => s.id))].length,
        averageTransactionValue: completedTransactions.length + completedStoreOrders.length > 0 ? (totalRevenue / (completedTransactions.length + completedStoreOrders.length)) : 0,
        conversionRate: filteredAppointments.length > 0 ? ((completedAppointments / filteredAppointments.length) * 100) : 0
      },
      analytics: {
        serviceRevenue: Object.entries(serviceRevenue)
          .map(([name, revenue]) => ({ name, revenue }))
          .sort((a, b) => b.revenue - a.revenue),
        paymentMethods: Object.entries(paymentMethods)
          .map(([method, count]) => ({ method, count }))
          .sort((a, b) => b.count - a.count),
        staffPerformance: Object.entries(staffPerformance)
          .map(([name, { count, servicesCount, revenue }]) => ({
            name,
            appointments: count,
            servicesCount,
            revenue,
            averageRevenue: revenue / count
          }))
          .sort((a, b) => b.revenue - a.revenue)
      },
      tallyRecords,
      dailySchedule: timeSlotsArr
    };
  }, [activeShopId, reportMode, selectedDate, selectedMonth, selectedYear, appointments, tallyItems, storeOrders, purchases, employees, customers, services, expenseRows,expenseScope,expectedExpenseScope]);

  const staffPerformanceRows = useMemo<StaffPerformanceRow[]>(() => {
    const periodRows = new Map(filteredData.analytics.staffPerformance.map(row => [row.name, row]));
    return employees
      .map(employee => {
        const performance = periodRows.get(employee.name);
        return {
          id: employee.id,
          name: employee.name,
          initials: employee.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase(),
          servicesCount: performance?.servicesCount ?? 0,
          revenue: performance?.revenue ?? 0,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [employees, filteredData.analytics.staffPerformance]);

  const topPerformers = useMemo(() => staffPerformanceRows
    .filter(row => row.revenue > 0 || row.servicesCount > 0)
    .slice(0, 4), [staffPerformanceRows]);

  const branchStaff = useMemo(
    () => employees.filter(employee => Number(employee.shopId || 1) === activeShopId),
    [activeShopId, employees],
  );

  useEffect(() => {
    if (branchStaff.length === 0) {
      setSelectedTallyStaffId('');
      return;
    }
    if (!branchStaff.some(employee => employee.id === selectedTallyStaffId)) {
      setSelectedTallyStaffId(branchStaff[0].id);
    }
  }, [branchStaff, selectedTallyStaffId]);

  const staffTallyReports = useMemo(() => {
    const monthPrefix = `${selectedYear}-${selectedMonth}`;
    const yearPrefix = selectedYear;
    const matchesStaff = (appointment: typeof appointments[number], staff: typeof branchStaff[number]) => {
      const employeeId = String(appointment.employeeId || '').toLowerCase();
      const employeeName = String(appointment.employeeName || '').toLowerCase();
      return employeeId === String(staff.id).toLowerCase()
        || employeeId === staff.name.toLowerCase()
        || employeeName === staff.name.toLowerCase()
        || (!!staff.userName && employeeId === staff.userName.toLowerCase());
    };
    const periodRows = reportMode === 'monthly'
      ? Array.from({ length: new Date(Number(selectedYear), Number(selectedMonth), 0).getDate() }, (_, index) => {
          const day = index + 1;
          const key = `${monthPrefix}-${String(day).padStart(2, '0')}`;
          const date = new Date(Number(selectedYear), Number(selectedMonth) - 1, day);
          return { key, label: `${String(day).padStart(2, '0')} ${date.toLocaleString('en-IN', { month: 'short' })} (${date.toLocaleString('en-IN', { weekday: 'short' })})` };
        })
      : Array.from({ length: 12 }, (_, index) => ({
          key: `${yearPrefix}-${String(index + 1).padStart(2, '0')}`,
          label: new Date(Number(selectedYear), index, 1).toLocaleString('en-IN', { month: 'long' }),
        }));

    return branchStaff.map(staff => {
      const staffType = staff.staffType || 'REGULAR_STAFF';
      const rows = periodRows.map(period => {
        const paidAppointments = appointments.filter(appointment => {
          if (!sameBranch(appointment, activeShopId) || appointment.status === 'cancelled') return false;
          if (!matchesStaff(appointment, staff)) return false;
          const appointmentDate = businessDay(appointment.date);
          const inPeriod = reportMode === 'monthly' ? appointmentDate === period.key : appointmentDate.startsWith(period.key);
          return inPeriod && !appointment.paymentReconciliationRequired && money(appointment.paidAmount) > 0;
        });
        const totalEarning = money(paidAppointments.reduce((sum, appointment) => sum + money(appointment.paidAmount), 0));
        const adminShare = staffType === 'ADMIN_STAFF'
          ? totalEarning
          : staffType === 'MANAGER_STAFF'
            ? 0
            : Math.round(totalEarning * 0.55);
        const staffShare = money(totalEarning - adminShare);
        const expenses = money(staffExpenses
          .filter(expense => {
            if (String(expense.staffId) !== String(staff.id)) return false;
            const effectiveDate = expense.deferredToMonth || expense.date;
            return reportMode === 'monthly' ? effectiveDate === period.key : effectiveDate.startsWith(period.key);
          })
          .reduce((sum, expense) => sum + money(expense.amount), 0));
        return {
          ...period,
          appointmentCount: paidAppointments.length,
          totalEarning,
          adminShare,
          staffShare,
          expenses,
        };
      });
      const totals = rows.reduce((summary, row) => ({
        appointmentCount: summary.appointmentCount + row.appointmentCount,
        totalEarning: money(summary.totalEarning + row.totalEarning),
        adminShare: money(summary.adminShare + row.adminShare),
        staffShare: money(summary.staffShare + row.staffShare),
        expenses: money(summary.expenses + row.expenses),
      }), { appointmentCount: 0, totalEarning: 0, adminShare: 0, staffShare: 0, expenses: 0 });
      const commissionAvailable = Math.max(0, totals.staffShare - totals.expenses);
      const loanDeduction = staffType === 'ADMIN_STAFF' ? 0 : Math.min(money(staff.credits), commissionAvailable);
      const finalStaffPayment = staffType === 'ADMIN_STAFF'
        ? 0
        : Math.max(0, money(totals.staffShare - totals.expenses - money(staff.credits)));
      const finalAdminCommission = staffType === 'ADMIN_STAFF'
        ? Math.max(0, money(totals.totalEarning - totals.expenses))
        : money(totals.adminShare + totals.expenses + loanDeduction);
      return {
        staff,
        staffType,
        rows,
        totals,
        loanDeduction,
        finalStaffPayment,
        finalAdminCommission,
      };
    });
  }, [activeShopId, appointments, branchStaff, reportMode, selectedMonth, selectedYear, staffExpenses]);

  const selectedStaffTally = staffTallyReports.find(report => report.staff.id === selectedTallyStaffId)
    || staffTallyReports[0]
    || null;

  const revenueOverviewData = useMemo(() => {
    const parseHour = (value?: string) => {
      if (!value) return 12;
      if (/T|Z|[+-]\d{2}:?\d{2}$/.test(value)) {
        const parsed = new Date(value);
        if (!Number.isNaN(parsed.getTime())) {
          return Number(new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            hourCycle: 'h23',
          }).format(parsed));
        }
      }
      const match = value.match(/(\d{1,2})(?::\d{2})?\s*(AM|PM)?/i);
      if (!match) return 12;
      let hour = Number(match[1]);
      const meridiem = match[2]?.toUpperCase();
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;
      return Math.min(23, Math.max(0, hour));
    };

    const buckets = reportMode === 'daily'
      ? Array.from({ length: 15 }, (_, index) => {
          const hour = index + 9;
          return { key: String(hour), label: `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`, revenue: 0, appointments: 0 };
        })
      : reportMode === 'monthly'
        ? Array.from(
            { length: new Date(Number(selectedYear), Number(selectedMonth), 0).getDate() },
            (_, index) => ({ key: String(index + 1).padStart(2, '0'), label: String(index + 1), revenue: 0, appointments: 0 }),
          )
        : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
            .map((label, index) => ({ key: String(index + 1).padStart(2, '0'), label, revenue: 0, appointments: 0 }));
    const byKey = new Map(buckets.map(bucket => [bucket.key, bucket]));
    const keyFor = (date: string, time?: string) => reportMode === 'daily'
      ? String(parseHour(time))
      : reportMode === 'monthly'
        ? date.slice(8, 10)
        : date.slice(5, 7);

    filteredData.transactions
      .filter(item => item.paymentStatus === 'completed')
      .forEach(item => {
        const date = collectionDay(item);
        const bucket = byKey.get(keyFor(date, item.time));
        if (bucket) bucket.revenue += money(item.totalCost);
      });
    filteredData.storeOrders
      .filter(order => order.paymentStatus === 'completed' && order.orderStatus !== 'cancelled')
      .forEach(order => {
        const date = storeCollectionDay(order);
        const bucket = byKey.get(keyFor(date, order.orderDate));
        if (bucket) bucket.revenue += money(order.totalAmount);
      });
    filteredData.appointments.forEach(appointment => {
      const date = businessDay(appointment.date);
      const bucket = byKey.get(keyFor(date, appointment.time));
      if (bucket && appointment.status !== 'cancelled') bucket.appointments += 1;
    });

    return buckets;
  }, [filteredData, reportMode, selectedMonth, selectedYear]);

  const storeReportData = useMemo(() => {
    const completedOrders = filteredData.storeOrders.filter(
      order => order.paymentStatus === 'completed' && order.orderStatus !== 'cancelled' && !!storeCollectionDay(order),
    );
    const purchaseCost = money(filteredData.purchases.reduce((sum, purchase) => sum + money(purchase.totalAmount), 0));
    const purchasePaid = money(filteredData.purchases.reduce((sum, purchase) => sum + money(purchase.paidAmount), 0));
    const purchaseBalance = money(filteredData.purchases.reduce((sum, purchase) => sum + money(purchase.balanceAmount), 0));
    const salesRevenue = money(completedOrders.reduce((sum, order) => sum + money(order.totalAmount), 0));
    const profitLoss = money(salesRevenue - purchaseCost);
    const profitMargin = salesRevenue > 0 ? (profitLoss / salesRevenue) * 100 : 0;

    return {
      completedOrders,
      purchaseCost,
      purchasePaid,
      purchaseBalance,
      salesRevenue,
      profitLoss,
      profitMargin,
      totalOrders: filteredData.storeOrders.length,
      completedOrderCount: completedOrders.length,
      cancelledOrderCount: filteredData.storeOrders.filter(order => order.orderStatus === 'cancelled').length,
      totalPurchaseInvoices: filteredData.purchases.length,
      averageOrderValue: completedOrders.length > 0 ? salesRevenue / completedOrders.length : 0,
    };
  }, [filteredData.purchases, filteredData.storeOrders]);

  const storeTrendData = useMemo(() => {
    if (reportMode === 'daily') {
      return [{
        key: filteredData.periodKey,
        label: filteredData.periodLabel,
        salesRevenue: storeReportData.salesRevenue,
        purchaseCost: storeReportData.purchaseCost,
      }];
    }

    const buckets = reportMode === 'monthly'
      ? Array.from(
          { length: new Date(Number(selectedYear), Number(selectedMonth), 0).getDate() },
          (_, index) => ({
            key: String(index + 1).padStart(2, '0'),
            label: String(index + 1),
            salesRevenue: 0,
            purchaseCost: 0,
          }),
        )
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((label, index) => ({
          key: String(index + 1).padStart(2, '0'),
          label,
          salesRevenue: 0,
          purchaseCost: 0,
        }));
    const byKey = new Map(buckets.map(bucket => [bucket.key, bucket]));
    const bucketKey = (date: string) => reportMode === 'monthly' ? date.slice(8, 10) : date.slice(5, 7);

    storeReportData.completedOrders.forEach(order => {
      const date = storeCollectionDay(order);
      const bucket = byKey.get(bucketKey(date));
      if (bucket) bucket.salesRevenue += money(order.totalAmount);
    });
    filteredData.purchases.forEach(purchase => {
      const date = businessDay(purchase.purchaseDate);
      const bucket = byKey.get(bucketKey(date));
      if (bucket) bucket.purchaseCost += money(purchase.totalAmount);
    });

    return buckets;
  }, [filteredData.periodKey, filteredData.periodLabel, filteredData.purchases, reportMode, selectedMonth, selectedYear, storeReportData]);

  // Export to CSV Function
  const exportAllToCSV = () => {
    if(expenseScope!==expectedExpenseScope){toast.error('Wait for expense records to load before exporting.');return;}
    try {
      const { periodLabel, stats, expensesBreakdown, analytics, tallyRecords, dailySchedule, storeOrders: ordersList, purchases: purchaseList } = filteredData;
      const csvLines: string[] = [];

      // Header
      csvLines.push(`"ApplePai - ${reportMode.toUpperCase()} SALON REPORT"`);
      csvLines.push(`"Report Period","${periodLabel}"`);
      csvLines.push(`"Report Mode","${reportMode.toUpperCase()}"`);
      csvLines.push(`"Generated At","${format(new Date(), 'yyyy-MM-dd HH:mm:ss')}"`);
      csvLines.push('');

      // Executive Summary
      csvLines.push(`"--- 1. EXECUTIVE FINANCIAL SUMMARY ---"`);
      csvLines.push(`"Metric","Value (INR)"`);
      csvLines.push(`"Total Monthly/Daily Revenue","INR ${stats.totalRevenue.toFixed(2)}"`);
      csvLines.push(`"  - Appointment & Tally Revenue","INR ${stats.tallyRevenue.toFixed(2)}"`);
      csvLines.push(`"  - Store Sales Revenue","INR ${stats.storeRevenue.toFixed(2)}"`);
      csvLines.push(`"Total Operational Expenses","INR ${expensesBreakdown.totalExpenses.toFixed(2)}"`);
      csvLines.push(`"Collections less recorded expenses","INR ${expensesBreakdown.netRevenue.toFixed(2)}"`);
      csvLines.push(`"Surplus Margin (%)","${expensesBreakdown.profitMargin}%"`);
      csvLines.push(`"Completed Appointments","${stats.completedAppointments}"`);
      csvLines.push(`"Total Transactions","${stats.totalTransactions}"`);
      csvLines.push(`"Conversion Rate","${stats.conversionRate.toFixed(1)}%"`);
      csvLines.push(`"Average Transaction Value","INR ${stats.averageTransactionValue.toFixed(2)}"`);
      csvLines.push('');

      // Expenses Breakdown Section
      csvLines.push(`"--- 2. EXPENSES BREAKDOWN ---"`);
      csvLines.push(`"Expense Category","Amount (INR)","Description"`);
      csvLines.push(`"Staff Monthly Salaries","${expensesBreakdown.salaries.toFixed(2)}","Fixed payouts for ${employees.length} staff members"`);
      csvLines.push(`"Electricity Utility Bill","${expensesBreakdown.electricity.toFixed(2)}","Electricity utility charges"`);
      csvLines.push(`"Shop Premises Rent","${expensesBreakdown.shopRent.toFixed(2)}","Monthly commercial shop rent"`);
      csvLines.push(`"Material & Inventory Cost","${expensesBreakdown.materialCost.toFixed(2)}","Recorded material expense amounts"`);
      csvLines.push(`"Miscellaneous & Custom Expenses","${expensesBreakdown.miscCost.toFixed(2)}","Custom operational costs"`);
      csvLines.push(`"GRAND TOTAL EXPENSES","${expensesBreakdown.totalExpenses.toFixed(2)}","Total expenses for period"`);
      csvLines.push('');

      // Itemized Miscellaneous Expenses
      csvLines.push(`"--- 3. ITEMIZED MISCELLANEOUS EXPENSES ---"`);
      csvLines.push(`"Expense Title","Category","Date","Cost (INR)"`);
      if (expensesBreakdown.miscList.length > 0) {
        expensesBreakdown.miscList.forEach(m => {
          csvLines.push(csvRow([m.title,m.category,m.date,m.amount.toFixed(2)]));
        });
      } else {
        csvLines.push(`"No custom expenses logged for this period","","",""`);
      }
      csvLines.push('');

      // Itemized Purchase Invoices
      csvLines.push(`"--- 4. PURCHASE INVOICES ---"`);
      csvLines.push(`"Invoice #","Purchase Date","Supplier","Items","Total (INR)","Paid (INR)","Balance (INR)","Payment Status","Payment Mode"`);
      if (purchaseList.length > 0) {
        purchaseList.forEach(purchase => {
          const itemSummary = purchase.items.map(item => `${item.productName} x ${item.quantity}`).join(', ');
          csvLines.push(csvRow([
            purchase.invoiceNumber,
            purchase.purchaseDate,
            purchase.supplierName,
            itemSummary,
            purchase.totalAmount.toFixed(2),
            purchase.paidAmount.toFixed(2),
            purchase.balanceAmount.toFixed(2),
            purchase.paymentStatus,
            purchase.paymentMode
          ]));
        });
      } else {
        csvLines.push(`"No purchase invoices for this period","","","","","","","",""`);
      }
      csvLines.push('');

      // Schedule & Appointments
      csvLines.push(`"--- 5. SCHEDULE & APPOINTMENTS ---"`);
      csvLines.push(`"Time Slot","Customer","Services","Staff","Status"`);
      let hasSchedule = false;
      dailySchedule.forEach(slot => {
        slot.appointments.forEach(apt => {
          hasSchedule = true;
          csvLines.push(csvRow([slot.time,apt.customer,apt.services,apt.staff,apt.status]));
        });
      });
      if (!hasSchedule) csvLines.push(`"No scheduled appointments for this period","","","",""`);
      csvLines.push('');

      // Tally Billing Records
      csvLines.push(`"--- 6. TRANSACTIONS & TALLY RECORDS ---"`);
      csvLines.push(`"Collection / Entry Date","Time","Customer Name","Staff Name","Services","Amount (INR)","Payment Method","Status"`);
      if (tallyRecords.length > 0) {
        tallyRecords.forEach(rec => {
          csvLines.push(csvRow([rec.date,rec.time,rec.customerName,rec.staffName,rec.services,rec.amount,rec.paymentMethod,rec.status]));
        });
      } else {
        csvLines.push(`"No billing records for this period","","","","","",""`);
      }
      csvLines.push('');

      // Store Product Orders
      csvLines.push(`"--- 7. ONLINE STORE ORDERS ---"`);
      csvLines.push(`"Order #","Customer","Order Date","Items Count","Total Amount (INR)","Payment","Status","Collection Date"`);
      if (ordersList.length > 0) {
        ordersList.forEach(ord => {
          csvLines.push(csvRow([ord.orderNumber,ord.customerName,ord.orderDate,ord.items.length,ord.totalAmount,ord.paymentMethod,ord.orderStatus,storeCollectionDay(ord)]));
        });
      } else {
        csvLines.push(`"No store orders for this period","","","","","",""`);
      }
      csvLines.push('');

      // Service Revenue
      csvLines.push(`"--- 8. SERVICE REVENUE ANALYTICS ---"`);
      csvLines.push(`"Service Name","Revenue (INR)","Percentage Share"`);
      if (analytics.serviceRevenue.length > 0) {
        const totalRev = stats.totalRevenue || 1;
        analytics.serviceRevenue.forEach(svc => {
          const share = ((svc.revenue / totalRev) * 100).toFixed(1);
          csvLines.push(csvRow([svc.name,svc.revenue.toFixed(2),share+'%']));
        });
      } else {
        csvLines.push(`"No service revenue for this period","",""`);
      }
      csvLines.push('');

      // Staff Performance
      csvLines.push(`"--- 9. STAFF PERFORMANCE ANALYTICS ---"`);
      csvLines.push(`"Staff Name","Collected Receipts","Total Revenue (INR)","Average Revenue per Receipt (INR)"`);
      if (analytics.staffPerformance.length > 0) {
        analytics.staffPerformance.forEach(st => {
          csvLines.push(csvRow([st.name,st.appointments,st.revenue.toFixed(2),st.averageRevenue.toFixed(2)]));
        });
      } else {
        csvLines.push(`"No staff performance data for this period","","",""`);
      }

      if (reportMode !== 'daily') {
        csvLines.push('');
        csvLines.push(`"--- 10. STAFF PAYMENTS TALLY (${reportMode.toUpperCase()}) ---"`);
        staffTallyReports.forEach(report => {
          csvLines.push(csvRow(['Staff', report.staff.name, 'Type', report.staffType]));
          csvLines.push(csvRow([
            reportMode === 'monthly' ? 'Date' : 'Month',
            'Paid Bookings',
            'Total Earning (INR)',
            'Admin Share (INR)',
            'Staff Share (INR)',
            'Staff Expenses (INR)',
          ]));
          report.rows.forEach(row => csvLines.push(csvRow([
            row.label,
            row.appointmentCount,
            row.totalEarning.toFixed(2),
            row.adminShare.toFixed(2),
            row.staffShare.toFixed(2),
            row.expenses.toFixed(2),
          ])));
          csvLines.push(csvRow([
            reportMode === 'monthly' ? 'MONTH TOTAL' : 'YEAR TOTAL',
            report.totals.appointmentCount,
            report.totals.totalEarning.toFixed(2),
            report.totals.adminShare.toFixed(2),
            report.totals.staffShare.toFixed(2),
            report.totals.expenses.toFixed(2),
          ]));
          csvLines.push(csvRow(['Settlement Summary', 'Loan Recovery', report.loanDeduction.toFixed(2), 'Final Staff Payment', report.finalStaffPayment.toFixed(2), 'Final Admin Commission', report.finalAdminCommission.toFixed(2)]));
          csvLines.push('');
        });
      }

      // Download CSV File
      const csvContent = csvLines.join('\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const fileName = `saloniq-${reportMode}-report-${filteredData.periodKey}.csv`;
      link.setAttribute('href', url);
      link.setAttribute('download', fileName);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`CSV report downloaded: ${fileName}`);
    } catch (err) {
      console.error('CSV Generation error:', err);
      toast.error('Failed to generate CSV report. Please try again.');
    }
  };

  const exportStoreToCSV = () => {
    try {
      const csvLines: string[] = [
        `"ApplePai - ${reportMode.toUpperCase()} STORE REPORT"`,
        csvRow(['Report Period', filteredData.periodLabel]),
        csvRow(['Report Mode', reportMode.toUpperCase()]),
        csvRow(['Generated At', format(new Date(), 'yyyy-MM-dd HH:mm:ss')]),
        '',
        '"--- 1. STORE FINANCIAL SUMMARY ---"',
        csvRow(['Metric', 'Value']),
        csvRow(['Store Sales Revenue (INR)', storeReportData.salesRevenue.toFixed(2)]),
        csvRow(['Purchase Cost (INR)', storeReportData.purchaseCost.toFixed(2)]),
        csvRow(['Paid Purchase Cost (INR)', storeReportData.purchasePaid.toFixed(2)]),
        csvRow(['Outstanding Purchase Balance (INR)', storeReportData.purchaseBalance.toFixed(2)]),
        csvRow(['Profit / Loss (INR)', storeReportData.profitLoss.toFixed(2)]),
        csvRow(['Profit Margin (%)', storeReportData.profitMargin.toFixed(1)]),
        csvRow(['Total Store Orders', storeReportData.totalOrders]),
        csvRow(['Completed Paid Orders', storeReportData.completedOrderCount]),
        csvRow(['Cancelled Orders', storeReportData.cancelledOrderCount]),
        csvRow(['Average Order Value (INR)', storeReportData.averageOrderValue.toFixed(2)]),
        '',
        '"--- 2. PURCHASE HISTORY ---"',
        csvRow(['Invoice #', 'Date', 'Supplier', 'Items', 'Total (INR)', 'Paid (INR)', 'Balance (INR)', 'Status', 'Payment Mode']),
      ];

      if (filteredData.purchases.length > 0) {
        filteredData.purchases.forEach(purchase => csvLines.push(csvRow([
          purchase.invoiceNumber,
          purchase.purchaseDate,
          purchase.supplierName,
          purchase.items.map(item => `${item.productName} x ${item.quantity}`).join(', '),
          purchase.totalAmount.toFixed(2),
          purchase.paidAmount.toFixed(2),
          purchase.balanceAmount.toFixed(2),
          purchase.paymentStatus,
          purchase.paymentMode,
        ])));
      } else {
        csvLines.push(csvRow(['No purchase invoices for this period']));
      }

      csvLines.push('', '"--- 3. STORE SALES ORDER HISTORY ---"');
      csvLines.push(csvRow(['Order #', 'Customer', 'Phone', 'Order Date', 'Items', 'Total (INR)', 'Payment Method', 'Payment Status', 'Order Status', 'Collection Date']));
      if (filteredData.storeOrders.length > 0) {
        filteredData.storeOrders.forEach(order => csvLines.push(csvRow([
          order.orderNumber,
          order.customerName,
          order.customerPhone,
          order.orderDate,
          order.items.map(item => `${item.productName} x ${item.quantity}`).join(', '),
          order.totalAmount.toFixed(2),
          order.paymentMethod,
          order.paymentStatus,
          order.orderStatus,
          storeCollectionDay(order),
        ])));
      } else {
        csvLines.push(csvRow(['No store orders for this period']));
      }

      csvLines.push('', '"--- 4. PURCHASE COST VS SALES REVENUE ---"');
      csvLines.push(csvRow(['Period', 'Purchase Cost (INR)', 'Sales Revenue (INR)', 'Profit / Loss (INR)']));
      storeTrendData.forEach(row => csvLines.push(csvRow([
        row.label,
        row.purchaseCost.toFixed(2),
        row.salesRevenue.toFixed(2),
        money(row.salesRevenue - row.purchaseCost).toFixed(2),
      ])));

      const csvContent = csvLines.join('\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const fileName = `saloniq-${reportMode}-store-report-${filteredData.periodKey}.csv`;
      link.href = url;
      link.download = fileName;
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Store CSV report downloaded: ${fileName}`);
    } catch (error) {
      console.error('Store CSV generation error:', error);
      toast.error('Failed to generate the store CSV report. Please try again.');
    }
  };

  // Export to PDF Function
  const generatePDF = () => {
    if(expenseScope!==expectedExpenseScope){toast.error('Wait for expense records to load before exporting.');return;}
    try {
      const { periodLabel, stats, expensesBreakdown, analytics, tallyRecords, dailySchedule, purchases: purchaseList } = filteredData;
      const doc: jsPDF & { lastAutoTable?: { finalY: number } } = new jsPDF();
      let yPos = 20;

      // Header Title
      doc.setFontSize(22);
      doc.setTextColor(30, 41, 59);
      doc.text('ApplePai - Salon Management Report', 105, 25, { align: 'center' });

      doc.setFontSize(13);
      doc.setTextColor(217, 119, 6);
      doc.text(`Report Period: ${periodLabel} (${reportMode.toUpperCase()} REPORT)`, 105, 34, { align: 'center' });

      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated on: ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`, 105, 41, { align: 'center' });

      yPos = 50;

      // Section 1: Executive Financial Summary (Revenue vs Expenses vs Net Revenue)
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('1. Executive Financial Summary', 14, yPos);
      yPos += 5;

      const summaryRows = [
        ['Total Revenue (Appointments + Store Sales)', `INR ${stats.totalRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
        ['Total Operational Expenses', `INR ${expensesBreakdown.totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
        ['Net Revenue (Profit / Loss)', `INR ${expensesBreakdown.netRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${expensesBreakdown.profitMargin}% margin)`],
        ['Completed Appointments', `${stats.completedAppointments}`],
        ['Total Billing & Store Transactions', `${stats.totalTransactions}`],
        ['Appointment Conversion Rate', `${stats.conversionRate.toFixed(1)}%`],
        ['Average Transaction Value', `INR ${stats.averageTransactionValue.toFixed(2)}`]
      ];

      autoTable(doc, {
        startY: yPos,
        head: [['Financial & Operational Metric', 'Value']],
        body: summaryRows,
        theme: 'grid',
        headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 3.5 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 110 },
          1: { cellWidth: 65 }
        }
      });

      yPos = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 12 : yPos + 40;

      // Section 2: Expenses Breakdown Table
      if (yPos > 230) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('2. Operational Expenses Breakdown', 14, yPos);
      yPos += 5;

      const expensesRows = [
        ['Staff Monthly Salaries', `INR ${expensesBreakdown.salaries.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, `${expensesBreakdown.totalExpenses > 0 ? ((expensesBreakdown.salaries / expensesBreakdown.totalExpenses) * 100).toFixed(1) : 0}%`],
        ['Electricity Utility Bill', `INR ${expensesBreakdown.electricity.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, `${expensesBreakdown.totalExpenses > 0 ? ((expensesBreakdown.electricity / expensesBreakdown.totalExpenses) * 100).toFixed(1) : 0}%`],
        ['Commercial Premises Shop Rent', `INR ${expensesBreakdown.shopRent.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, `${expensesBreakdown.totalExpenses > 0 ? ((expensesBreakdown.shopRent / expensesBreakdown.totalExpenses) * 100).toFixed(1) : 0}%`],
        ['Material & Inventory Purchases', `INR ${expensesBreakdown.materialCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, `${expensesBreakdown.totalExpenses > 0 ? ((expensesBreakdown.materialCost / expensesBreakdown.totalExpenses) * 100).toFixed(1) : 0}%`],
        ['Miscellaneous & Custom Costs', `INR ${expensesBreakdown.miscCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, `${expensesBreakdown.totalExpenses > 0 ? ((expensesBreakdown.miscCost / expensesBreakdown.totalExpenses) * 100).toFixed(1) : 0}%`],
        ['TOTAL OPERATIONAL EXPENSES', `INR ${expensesBreakdown.totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, '100%']
      ];

      autoTable(doc, {
        startY: yPos,
        head: [['Expense Category', 'Cost Amount', 'Expense Share']],
        body: expensesRows,
        theme: 'grid',
        headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 3.5 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 95 },
          1: { cellWidth: 50 },
          2: { cellWidth: 30 }
        }
      });

      yPos = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 12 : yPos + 35;

      // Section 3: Itemized Purchase Invoices
      if (yPos > 215) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('3. Purchase Invoices', 14, yPos);
      yPos += 5;

      if (purchaseList.length > 0) {
        autoTable(doc, {
          startY: yPos,
          head: [['Invoice', 'Date', 'Supplier', 'Items', 'Total', 'Paid', 'Balance', 'Status']],
          body: purchaseList.map(purchase => [
            purchase.invoiceNumber,
            purchase.purchaseDate,
            purchase.supplierName,
            purchase.items.map(item => `${item.productName} x ${item.quantity}`).join(', '),
            `INR ${purchase.totalAmount.toFixed(2)}`,
            `INR ${purchase.paidAmount.toFixed(2)}`,
            `INR ${purchase.balanceAmount.toFixed(2)}`,
            purchase.paymentStatus
          ]),
          theme: 'grid',
          headStyles: { fillColor: [124, 58, 237], textColor: [255, 255, 255] },
          styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' },
          columnStyles: {
            0: { cellWidth: 22 },
            1: { cellWidth: 20 },
            2: { cellWidth: 28 },
            3: { cellWidth: 42 },
            4: { cellWidth: 22 },
            5: { cellWidth: 20 },
            6: { cellWidth: 20 },
            7: { cellWidth: 20 }
          }
        });
        yPos = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 12 : yPos + 30;
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No purchase invoices for this period.', 14, yPos + 4);
        yPos += 12;
      }

      // Section 4: Schedule & Appointments
      if (yPos > 230) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('4. Schedule & Appointments', 14, yPos);
      yPos += 5;

      const scheduleRows: Array<[string, string, string, string, string]> = [];
      dailySchedule.forEach(slot => {
        slot.appointments.forEach(apt => {
          scheduleRows.push([
            slot.time,
            apt.customer,
            apt.services,
            apt.staff,
            apt.status.toUpperCase()
          ]);
        });
      });

      if (scheduleRows.length > 0) {
        autoTable(doc, {
          startY: yPos,
          head: [['Time Slot', 'Customer', 'Services', 'Staff', 'Status']],
          body: scheduleRows,
          theme: 'grid',
          headStyles: { fillColor: [59, 130, 246], textColor: [255, 255, 255] },
          styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak' },
          columnStyles: {
            0: { cellWidth: 30 },
            1: { cellWidth: 35 },
            2: { cellWidth: 55 },
            3: { cellWidth: 35 },
            4: { cellWidth: 20 }
          }
        });
        yPos = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 12 : yPos + 30;
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No scheduled appointments for this period.', 14, yPos + 4);
        yPos += 12;
      }

      // Section 5: Transactions & Tally Records
      if (yPos > 230) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('5. Transactions & Tally Records', 14, yPos);
      yPos += 5;

      if (tallyRecords.length > 0) {
        const tallyData = tallyRecords.map(tx => [
          tx.time || '',
          tx.customerName || 'Walk-in Customer',
          tx.staffName || 'N/A',
          tx.services || '',
          `INR ${tx.amount || 0}`,
          tx.paymentMethod || 'Cash',
          (tx.status || 'completed').toUpperCase()
        ]);

        autoTable(doc, {
          startY: yPos,
          head: [['Time', 'Customer', 'Staff', 'Services', 'Amount', 'Method', 'Status']],
          body: tallyData,
          theme: 'grid',
          headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
          styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak' },
          columnStyles: {
            0: { cellWidth: 20 },
            1: { cellWidth: 30 },
            2: { cellWidth: 30 },
            3: { cellWidth: 45 },
            4: { cellWidth: 20 },
            5: { cellWidth: 20 },
            6: { cellWidth: 20 }
          }
        });
        yPos = doc.lastAutoTable?.finalY ? doc.lastAutoTable.finalY + 12 : yPos + 30;
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No tally/billing records for this period.', 14, yPos + 4);
        yPos += 12;
      }

      // Section 6: Staff Performance
      if (yPos > 230) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('6. Staff Performance Analytics', 14, yPos);
      yPos += 5;

      if (analytics.staffPerformance.length > 0) {
        const staffData = analytics.staffPerformance.map(staff => [
          staff.name,
          `${staff.appointments}`,
          `INR ${staff.revenue.toFixed(2)}`,
          `INR ${staff.averageRevenue.toFixed(2)}`
        ]);

        autoTable(doc, {
          startY: yPos,
          head: [['Staff Name', 'Receipts', 'Total Revenue', 'Avg per Receipt']],
          body: staffData,
          theme: 'grid',
          headStyles: { fillColor: [236, 72, 153], textColor: [255, 255, 255] },
          styles: { fontSize: 8, cellPadding: 3 }
        });
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No staff performance data for this period.', 14, yPos + 4);
      }

      if (reportMode !== 'daily') {
        staffTallyReports.forEach(report => {
          doc.addPage();
          doc.setFontSize(13);
          doc.setTextColor(15, 23, 42);
          doc.text(`7. ${reportMode === 'monthly' ? 'Daily' : 'Monthly'} Payments Tally - ${report.staff.name}`, 14, 20);
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(`${periodLabel} | ${report.staffType.replace(/_/g, ' ')}`, 14, 27);
          autoTable(doc, {
            startY: 32,
            head: [[reportMode === 'monthly' ? 'Date' : 'Month', 'Paid', 'Total', 'Admin', 'Staff', 'Expenses']],
            body: report.rows.map(row => [
              row.label,
              String(row.appointmentCount),
              `INR ${row.totalEarning.toFixed(2)}`,
              `INR ${row.adminShare.toFixed(2)}`,
              `INR ${row.staffShare.toFixed(2)}`,
              `INR ${row.expenses.toFixed(2)}`,
            ]),
            foot: [[
              reportMode === 'monthly' ? 'MONTH TOTAL' : 'YEAR TOTAL',
              String(report.totals.appointmentCount),
              `INR ${report.totals.totalEarning.toFixed(2)}`,
              `INR ${report.totals.adminShare.toFixed(2)}`,
              `INR ${report.totals.staffShare.toFixed(2)}`,
              `INR ${report.totals.expenses.toFixed(2)}`,
            ]],
            theme: 'grid',
            headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255] },
            footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
            styles: { fontSize: 7.5, cellPadding: 2.2 },
          });
          const summaryY = (doc.lastAutoTable?.finalY || 32) + 8;
          if (summaryY > 245) doc.addPage();
          const startY = summaryY > 245 ? 20 : summaryY;
          doc.setFontSize(11);
          doc.setTextColor(15, 23, 42);
          doc.text(`${reportMode === 'monthly' ? 'Monthly' : 'Yearly'} Settlement Summary`, 14, startY);
          autoTable(doc, {
            startY: startY + 4,
            head: [['Gross Earnings', 'Admin Share', 'Staff Share', 'Expenses', 'Loan Recovery', 'Final Staff Payment']],
            body: [[
              `INR ${report.totals.totalEarning.toFixed(2)}`,
              `INR ${report.totals.adminShare.toFixed(2)}`,
              `INR ${report.totals.staffShare.toFixed(2)}`,
              `INR ${report.totals.expenses.toFixed(2)}`,
              `INR ${report.loanDeduction.toFixed(2)}`,
              `INR ${report.finalStaffPayment.toFixed(2)}`,
            ]],
            theme: 'grid',
            headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
            styles: { fontSize: 7.5, cellPadding: 2.5 },
          });
        });
      }

      // Footer Page Numbers
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Page ${i} of ${totalPages}  |  ApplePai ${reportMode.toUpperCase()} Report  |  ${periodLabel}`,
          105,
          doc.internal.pageSize.height - 10,
          { align: 'center' }
        );
      }

      const fileName = `saloniq-${reportMode}-report-${filteredData.periodKey}.pdf`;
      doc.save(fileName);
      toast.success(`PDF report downloaded: ${fileName}`);
    } catch (err) {
      console.error('PDF Generation error:', err);
      toast.error('Failed to generate PDF report. Please try again.');
    }
  };

  const generateStorePDF = () => {
    try {
      const doc: jsPDF & { lastAutoTable?: { finalY: number } } = new jsPDF();
      let yPos = 20;

      doc.setFontSize(21);
      doc.setTextColor(30, 41, 59);
      doc.text('ApplePai - Store Report', 105, 24, { align: 'center' });
      doc.setFontSize(12);
      doc.setTextColor(217, 119, 6);
      doc.text(`${filteredData.periodLabel} (${reportMode.toUpperCase()} REPORT)`, 105, 33, { align: 'center' });
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated on: ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`, 105, 40, { align: 'center' });
      yPos = 49;

      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('1. Store Financial Summary', 14, yPos);
      autoTable(doc, {
        startY: yPos + 5,
        head: [['Metric', 'Value']],
        body: [
          ['Store Sales Revenue', `INR ${storeReportData.salesRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
          ['Total Purchase Cost', `INR ${storeReportData.purchaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
          ['Purchase Amount Paid', `INR ${storeReportData.purchasePaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
          ['Outstanding Purchase Balance', `INR ${storeReportData.purchaseBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
          ['Profit / Loss', `INR ${storeReportData.profitLoss.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
          ['Profit Margin', `${storeReportData.profitMargin.toFixed(1)}%`],
          ['Completed / Total Orders', `${storeReportData.completedOrderCount} / ${storeReportData.totalOrders}`],
          ['Average Order Value', `INR ${storeReportData.averageOrderValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
        ],
        theme: 'grid',
        headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 3.5 },
      });
      yPos = (doc.lastAutoTable?.finalY ?? yPos + 45) + 12;

      if (yPos > 205) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('2. Purchase History', 14, yPos);
      if (filteredData.purchases.length > 0) {
        autoTable(doc, {
          startY: yPos + 5,
          head: [['Invoice', 'Date', 'Supplier', 'Total', 'Paid', 'Balance', 'Status']],
          body: filteredData.purchases.map(purchase => [
            purchase.invoiceNumber,
            purchase.purchaseDate,
            purchase.supplierName,
            `INR ${purchase.totalAmount.toFixed(2)}`,
            `INR ${purchase.paidAmount.toFixed(2)}`,
            `INR ${purchase.balanceAmount.toFixed(2)}`,
            purchase.paymentStatus,
          ]),
          theme: 'grid',
          headStyles: { fillColor: [124, 58, 237], textColor: [255, 255, 255] },
          styles: { fontSize: 7.5, cellPadding: 2.5, overflow: 'linebreak' },
        });
        yPos = (doc.lastAutoTable?.finalY ?? yPos + 35) + 12;
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No purchase invoices for this period.', 14, yPos + 9);
        yPos += 18;
      }

      if (yPos > 205) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('3. Store Sales Order History', 14, yPos);
      if (filteredData.storeOrders.length > 0) {
        autoTable(doc, {
          startY: yPos + 5,
          head: [['Order', 'Customer', 'Date', 'Items', 'Total', 'Payment', 'Status']],
          body: filteredData.storeOrders.map(order => [
            order.orderNumber,
            order.customerName,
            businessDay(order.orderDate),
            String(order.items.reduce((sum, item) => sum + item.quantity, 0)),
            `INR ${order.totalAmount.toFixed(2)}`,
            `${order.paymentMethod} / ${order.paymentStatus}`,
            order.orderStatus,
          ]),
          theme: 'grid',
          headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255] },
          styles: { fontSize: 7.2, cellPadding: 2.5, overflow: 'linebreak' },
        });
        yPos = (doc.lastAutoTable?.finalY ?? yPos + 35) + 12;
      } else {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text('No store orders for this period.', 14, yPos + 9);
        yPos += 18;
      }

      if (yPos > 205) { doc.addPage(); yPos = 20; }
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text('4. Purchase Cost vs Sales Revenue', 14, yPos);
      autoTable(doc, {
        startY: yPos + 5,
        head: [['Period', 'Purchase Cost', 'Sales Revenue', 'Profit / Loss']],
        body: storeTrendData.map(row => [
          row.label,
          `INR ${row.purchaseCost.toFixed(2)}`,
          `INR ${row.salesRevenue.toFixed(2)}`,
          `INR ${money(row.salesRevenue - row.purchaseCost).toFixed(2)}`,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
        styles: { fontSize: 8, cellPadding: 3 },
      });

      const totalPages = doc.getNumberOfPages();
      for (let page = 1; page <= totalPages; page += 1) {
        doc.setPage(page);
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Page ${page} of ${totalPages}  |  ApplePai STORE REPORT  |  ${filteredData.periodLabel}`,
          105,
          doc.internal.pageSize.height - 10,
          { align: 'center' },
        );
      }

      const fileName = `saloniq-${reportMode}-store-report-${filteredData.periodKey}.pdf`;
      doc.save(fileName);
      toast.success(`Store PDF report downloaded: ${fileName}`);
    } catch (error) {
      console.error('Store PDF generation error:', error);
      toast.error('Failed to generate the store PDF report. Please try again.');
    }
  };

  return (
    <div className="space-y-6">
      {(user?.role === 'ADMIN' || user?.role === 'MANAGER') && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
        <p className="font-bold">Financial year backup: 1 Apr {backupFiscalYearStart} – 31 Mar {backupFiscalYearStart + 1}</p>
        <p className="mt-1">Download and check this raw {user?.role === 'ADMIN' ? 'all-branch' : 'branch'} backup before 31 March, 11:40 PM IST. Cleanup starts only after an admin confirms the saved all-branch backup, and removes only records included before that backup. Download a fresh backup after year-end to cover any later records. Pending balances and current stock stay in the database.</p>
        <label className="mt-3 flex max-w-xs flex-col gap-1 font-medium">Financial year
          <select className="rounded-md border border-amber-300 bg-white px-3 py-2 text-foreground" value={backupFiscalYearStart} onChange={event => setBackupFiscalYearStart(Number(event.target.value))}>
            {Array.from({ length: 4 }, (_, index) => fiscalYearStart - index).map(year => <option key={year} value={year}>{year}–{year + 1}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" className="mt-3" disabled={backupBusy} onClick={() => void downloadFinancialYearBackup()}>
          <Download className="mr-2 h-4 w-4" />{backupBusy ? 'Preparing backup…' : 'Download full financial-year backup'}
        </Button>
      </div>}
      {(enableStoreReport || showSalonToggle) && (
        <div className="inline-flex w-full rounded-xl border border-border bg-muted/35 p-1 sm:w-auto" role="group" aria-label="Choose report download type">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={reportCategory === 'salon'}
            onClick={() => setReportCategory('salon')}
            className={cn(
              'h-9 flex-1 gap-2 px-4 text-xs font-bold sm:flex-none',
              reportCategory === 'salon' && 'bg-background text-amber-700 shadow-sm hover:bg-background dark:text-amber-300',
            )}
          >
            <Scissors className="h-4 w-4" />
            Salon Report Download
          </Button>
          {enableStoreReport && <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={reportCategory === 'store'}
            onClick={() => setReportCategory('store')}
            className={cn(
              'h-9 flex-1 gap-2 px-4 text-xs font-bold sm:flex-none',
              reportCategory === 'store' && 'bg-background text-emerald-700 shadow-sm hover:bg-background dark:text-emerald-300',
            )}
          >
            <StoreIcon className="h-4 w-4" />
            Store Report Download
          </Button>}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {reportCategory === 'store'
          ? 'Store reports use branch-scoped purchase invoices and paid store collections recorded in Supabase. Cancelled and unpaid orders are excluded from sales revenue.'
          : 'Collections use Asia/Kolkata payment dates. Expenses use recorded dates and amounts. Historical paid store orders without a collection date are excluded.'}
      </p>
      {reportCategory === 'salon' && expenseScope!==expectedExpenseScope&&<p role="status" className="text-amber-700">Expense records are loading or unavailable. Financial exports are disabled until they load.</p>}
      {/* Report Options Header Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 p-5 rounded-2xl bg-slate-900 text-white shadow-xl border border-slate-800">
        <div>
          <h3 className="text-xl font-extrabold tracking-tight text-amber-300 flex items-center gap-2">
            {reportCategory === 'store' ? <StoreIcon className="h-5 w-5 text-emerald-400" /> : <Download className="h-5 w-5 text-amber-400" />}
            {reportCategory === 'store' ? 'Store Export Center' : 'Salon Export Center'}
          </h3>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            {reportCategory === 'store'
              ? 'Download branch-scoped purchases, sales orders, revenue, profit/loss and cost-versus-sales performance.'
              : 'Download one branch-scoped report containing salon analytics, profit/loss, appointments, transactions, expenses and tally records.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Records included in each export">
            {(reportCategory === 'store'
              ? ['Purchase history', 'Store sales orders', 'Store revenue', 'Profit & loss', 'Cost vs sales']
              : ['Revenue analytics', 'Profit & loss', 'Appointments', 'Transactions & tally', 'Expenses']
            ).map(label => (
              <span key={label} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* Mode Selector & Date Controls */}
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {/* Report Mode Tabs */}
          <div className="bg-slate-800 p-1 rounded-xl flex items-center border border-slate-700">
            <button
              type="button"
              onClick={() => setReportMode('daily')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                reportMode === 'daily'
                  ? "bg-amber-500 text-amber-950 shadow-md"
                  : "text-slate-400 hover:text-white"
              )}
            >
              Daily Report
            </button>
            <button
              type="button"
              onClick={() => setReportMode('monthly')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                reportMode === 'monthly'
                  ? "bg-amber-500 text-amber-950 shadow-md"
                  : "text-slate-400 hover:text-white"
              )}
            >
              Monthly Report
            </button>
            <button
              type="button"
              onClick={() => setReportMode('yearly')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                reportMode === 'yearly'
                  ? "bg-amber-500 text-amber-950 shadow-md"
                  : "text-slate-400 hover:text-white"
              )}
            >
              Yearly Report
            </button>
          </div>

          {/* Daily Mode Date Picker */}
          {reportMode === 'daily' ? (
            <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'h-9 text-xs bg-slate-900 border-slate-700 text-white font-medium min-w-[150px]',
                    !selectedDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-3.5 w-3.5 text-amber-400" />
                  <span>{selectedDate ? format(selectedDate, 'dd MMM yyyy') : 'Pick Date'}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setIsCalendarOpen(false);
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          ) : reportMode === 'monthly' ? (
            /* Monthly Mode Month/Year Dropdown */
            <div className="flex items-center gap-1.5 bg-slate-800 p-1 rounded-xl border border-slate-700">
              <CalendarIcon className="h-4 w-4 text-amber-400 ml-1.5" />
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="w-[110px] h-8 text-xs bg-slate-900 border-slate-700 text-white font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="01">January</SelectItem>
                  <SelectItem value="02">February</SelectItem>
                  <SelectItem value="03">March</SelectItem>
                  <SelectItem value="04">April</SelectItem>
                  <SelectItem value="05">May</SelectItem>
                  <SelectItem value="06">June</SelectItem>
                  <SelectItem value="07">July</SelectItem>
                  <SelectItem value="08">August</SelectItem>
                  <SelectItem value="09">September</SelectItem>
                  <SelectItem value="10">October</SelectItem>
                  <SelectItem value="11">November</SelectItem>
                  <SelectItem value="12">December</SelectItem>
                </SelectContent>
              </Select>

              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-[85px] h-8 text-xs bg-slate-900 border-slate-700 text-white font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reportYears.map(year => <SelectItem key={year} value={year}>{year}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-slate-800 p-1 rounded-xl border border-slate-700">
              <CalendarIcon className="h-4 w-4 text-amber-400 ml-1.5" />
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger aria-label="Yearly report year" className="w-[100px] h-8 text-xs bg-slate-900 border-slate-700 text-white font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reportYears.map(year => <SelectItem key={year} value={year}>{year}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Action Export Buttons */}
          <div className="flex items-center gap-2">
            <Button 
              size="sm"
              className="bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs h-9 shadow-md cursor-pointer gap-1.5"
              onClick={reportCategory === 'store' ? generateStorePDF : generatePDF}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export PDF</span>
            </Button>
            
            <Button 
              variant="outline"
              size="sm"
              className="border-emerald-500/40 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-bold text-xs h-9 cursor-pointer gap-1.5"
              onClick={reportCategory === 'store' ? exportStoreToCSV : exportAllToCSV}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </Button>
          </div>
        </div>
      </div>

      {reportCategory === 'store' ? (
        <section aria-labelledby="store-download-heading" className="space-y-6">
          <div>
            <h3 id="store-download-heading" className="text-lg font-bold text-foreground">Store Report Snapshot</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Purchases, paid store collections and store profitability for {filteredData.periodLabel}.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            {[
              { label: 'Store Revenue', value: `₹${storeReportData.salesRevenue.toLocaleString('en-IN')}`, help: `${storeReportData.completedOrderCount} paid orders`, tone: 'emerald' },
              { label: 'Purchase Cost', value: `₹${storeReportData.purchaseCost.toLocaleString('en-IN')}`, help: `${storeReportData.totalPurchaseInvoices} invoices`, tone: 'violet' },
              { label: 'Profit / Loss', value: `₹${storeReportData.profitLoss.toLocaleString('en-IN')}`, help: `${storeReportData.profitMargin.toFixed(1)}% margin`, tone: storeReportData.profitLoss >= 0 ? 'amber' : 'rose' },
              { label: 'Purchase Paid', value: `₹${storeReportData.purchasePaid.toLocaleString('en-IN')}`, help: 'Supplier payments', tone: 'sky' },
              { label: 'Purchase Balance', value: `₹${storeReportData.purchaseBalance.toLocaleString('en-IN')}`, help: 'Outstanding amount', tone: 'rose' },
              { label: 'Average Order', value: `₹${storeReportData.averageOrderValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, help: `${storeReportData.totalOrders} total orders`, tone: 'slate' },
            ].map(metric => (
              <div
                key={metric.label}
                className={cn(
                  'min-h-28 rounded-xl border p-3.5',
                  metric.tone === 'emerald' && 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/25',
                  metric.tone === 'violet' && 'border-violet-200 bg-violet-50/70 dark:border-violet-900 dark:bg-violet-950/25',
                  metric.tone === 'amber' && 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/25',
                  metric.tone === 'rose' && 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/25',
                  metric.tone === 'sky' && 'border-sky-200 bg-sky-50/70 dark:border-sky-900 dark:bg-sky-950/25',
                  metric.tone === 'slate' && 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40',
                )}
              >
                <p className="text-[11px] font-bold text-muted-foreground">{metric.label}</p>
                <p className="mt-2 text-lg font-black tracking-tight text-foreground">{metric.value}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">{metric.help}</p>
              </div>
            ))}
          </div>

          <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <BarChart3 className="h-4 w-4 text-amber-500" />
                Purchase Cost vs Sales Revenue
              </CardTitle>
              <CardDescription className="text-xs">Recorded purchases compared with paid store collections for {filteredData.periodLabel}.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2">
              <div className="h-72 w-full min-w-0" role="img" aria-label={`Purchase cost versus store sales revenue chart for ${filteredData.periodLabel}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={storeTrendData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" style={{ fontSize: '11px' }} minTickGap={12} />
                    <YAxis style={{ fontSize: '11px' }} />
                    <Tooltip formatter={(value: number) => `₹${Number(value).toLocaleString('en-IN')}`} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="purchaseCost" name="Purchase Cost (₹)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    <Line type="monotone" dataKey="salesRevenue" name="Sales Revenue (₹)" stroke="#10b981" strokeWidth={3} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
            <CardHeader className="flex flex-row items-center justify-between gap-3 p-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-base font-bold">
                  <ShoppingCart className="h-4 w-4 text-emerald-500" /> Store Sales Order History
                </CardTitle>
                <CardDescription className="text-xs">All store orders recorded during the selected period.</CardDescription>
              </div>
              <Badge variant="outline" className="shrink-0 text-[10px]">{filteredData.storeOrders.length} orders</Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-xs">
                  <thead className="border-y bg-muted/60 text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3">Order Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredData.storeOrders.map(order => (
                      <tr key={order.id} className="hover:bg-muted/25">
                        <td className="px-4 py-3 font-bold">{order.orderNumber}</td>
                        <td className="px-4 py-3"><span className="block font-semibold">{order.customerName}</span><span className="text-[10px] text-muted-foreground">{order.customerPhone}</span></td>
                        <td className="px-4 py-3">{businessDay(order.orderDate)}</td>
                        <td className="px-4 py-3">{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                        <td className="px-4 py-3 text-right font-black">₹{order.totalAmount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 capitalize">{order.paymentMethod} · {order.paymentStatus}</td>
                        <td className="px-4 py-3"><Badge variant={order.orderStatus === 'cancelled' ? 'destructive' : 'secondary'} className="text-[10px] capitalize">{order.orderStatus.replace(/_/g, ' ')}</Badge></td>
                      </tr>
                    ))}
                    {filteredData.storeOrders.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No store orders found for this period.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
            <CardHeader className="flex flex-row items-center justify-between gap-3 p-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-base font-bold">
                  <FileSpreadsheet className="h-4 w-4 text-violet-500" /> Total Purchase History
                </CardTitle>
                <CardDescription className="text-xs">Supplier invoices and payment balances for the selected period.</CardDescription>
              </div>
              <Badge variant="outline" className="shrink-0 text-[10px]">₹{storeReportData.purchaseCost.toLocaleString('en-IN')} total</Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-y bg-muted/60 text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Invoice</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredData.purchases.map(purchase => (
                      <tr key={purchase.id} className="hover:bg-muted/25">
                        <td className="px-4 py-3 font-bold">{purchase.invoiceNumber}</td>
                        <td className="px-4 py-3">{purchase.purchaseDate}</td>
                        <td className="px-4 py-3 font-semibold">{purchase.supplierName}</td>
                        <td className="px-4 py-3">{purchase.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                        <td className="px-4 py-3 text-right font-black">₹{purchase.totalAmount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-right">₹{purchase.paidAmount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-right">₹{purchase.balanceAmount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3"><Badge variant="outline" className="text-[10px]">{purchase.paymentStatus}</Badge></td>
                      </tr>
                    ))}
                    {filteredData.purchases.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">No purchase invoices found for this period.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>
      ) : (
        <>
      {/* Analytics snapshot reused from the dashboard Analytics tab */}
      <section aria-labelledby="download-analytics-heading" className="space-y-6">
        <div>
          <h3 id="download-analytics-heading" className="text-lg font-bold text-foreground">Analytics Snapshot</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Revenue, staff performance and business health for {filteredData.periodLabel}.
          </p>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-6 xl:col-span-2">
            <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
              <CardHeader className="flex flex-row items-center justify-between gap-4 p-4 pb-2">
                <CardTitle className="flex min-w-0 items-center gap-2 text-base font-semibold">
                  <BarChart3 className="h-4 w-4 shrink-0 text-amber-500" />
                  <span className="truncate">Revenue Overview ({filteredData.periodLabel})</span>
                </CardTitle>
                <div className="shrink-0 text-right">
                  <span className="text-xs text-muted-foreground">Total Revenue</span>
                  <p className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                    ₹{filteredData.stats.totalRevenue.toLocaleString('en-IN')}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                <div className="h-64 w-full min-w-0" role="img" aria-label={`Revenue and appointments chart for ${filteredData.periodLabel}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={revenueOverviewData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="label" style={{ fontSize: '11px' }} minTickGap={12} />
                      <YAxis yAxisId="revenue" style={{ fontSize: '11px' }} />
                      <YAxis yAxisId="appointments" orientation="right" allowDecimals={false} style={{ fontSize: '11px' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar yAxisId="revenue" dataKey="revenue" name="Revenue (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Line yAxisId="appointments" type="monotone" dataKey="appointments" name="Appointments" stroke="#f59e0b" strokeWidth={3} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <StaffPerformanceWidget data={staffPerformanceRows} showViewAll={false} />
          </div>

          <div className="min-w-0 space-y-6">
            <CustomerRetentionWidget />
            <BusinessSummaryWidget
              reportMode={reportMode}
              periodLabel={filteredData.periodLabel}
              newCustomers={customers.filter(customer =>
                sameBranch(customer, activeShopId) &&
                customer.createdAt &&
                businessDay(customer.createdAt).startsWith(filteredData.periodKey)
              ).length}
              appointments={filteredData.stats.totalAppointments}
              revenue={filteredData.stats.totalRevenue}
              receipts={filteredData.stats.totalTransactions}
            />
            <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
              <CardHeader className="flex flex-row items-center justify-between gap-3 border-b-2 border-slate-300 p-4 dark:border-slate-700">
                <CardTitle className="flex items-center gap-2 text-sm font-bold">
                  <Award className="h-4 w-4 text-amber-500" />
                  Top Performers
                </CardTitle>
                <Badge variant="outline" className="max-w-[150px] truncate text-[10px] font-semibold">
                  {filteredData.periodLabel}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 p-4">
                {topPerformers.map((staff, index) => (
                  <div key={staff.id} className="flex min-w-0 items-center justify-between gap-3 rounded-lg p-2 hover:bg-muted/40">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white',
                        index === 0 ? 'bg-amber-500' : index === 1 ? 'bg-slate-500' : index === 2 ? 'bg-amber-700' : 'bg-slate-700',
                      )}>
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">{staff.name}</p>
                        <p className="text-[11px] text-muted-foreground">{staff.servicesCount} services</p>
                      </div>
                    </div>
                    <p className="shrink-0 text-xs font-bold text-foreground">₹{staff.revenue.toLocaleString('en-IN')}</p>
                  </div>
                ))}
                {topPerformers.length === 0 && (
                  <p className="py-8 text-center text-xs text-muted-foreground">No staff performance data for this period.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {enableStoreReport && reportMode !== 'daily' && (
        <section aria-labelledby="staff-tally-download-heading" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 id="staff-tally-download-heading" className="flex items-center gap-2 text-lg font-bold text-foreground">
                <Calculator className="h-5 w-5 text-amber-500" />
                Staff Payments Tally
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {reportMode === 'monthly'
                  ? `Daily earnings, commission split and monthly settlement for ${filteredData.periodLabel}.`
                  : `Month-wise earnings, commission split and yearly settlement summary for ${filteredData.periodLabel}.`}
              </p>
            </div>
            <Select value={selectedStaffTally?.staff.id || ''} onValueChange={setSelectedTallyStaffId}>
              <SelectTrigger aria-label="Select staff member for payments tally report" className="w-full sm:w-[260px]">
                <SelectValue placeholder="Select staff member" />
              </SelectTrigger>
              <SelectContent>
                {staffTallyReports.map(report => (
                  <SelectItem key={report.staff.id} value={report.staff.id}>{report.staff.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!staffExpensesReady ? (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              Staff expense records are loading. The tally will appear after the saved data is verified.
            </div>
          ) : selectedStaffTally ? (
            <>
              <Card className="overflow-hidden border-2 border-slate-300 shadow-md dark:border-slate-700">
                <CardHeader className="border-b bg-muted/30 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="h-10 w-10 border">
                        <AvatarImage src={selectedStaffTally.staff.photo} alt="" />
                        <AvatarFallback>{selectedStaffTally.staff.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">
                          {reportMode === 'monthly' ? 'Daily' : 'Monthly'} Earnings & Commission — {selectedStaffTally.staff.name}
                        </CardTitle>
                        <CardDescription className="text-xs">{filteredData.periodLabel} · Saved paid appointments and staff expenses</CardDescription>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline">
                        {selectedStaffTally.staffType === 'ADMIN_STAFF'
                          ? 'Admin 100% / Staff 0%'
                          : selectedStaffTally.staffType === 'MANAGER_STAFF'
                            ? 'Admin 0% / Manager 100%'
                            : 'Admin 55% / Staff 45%'}
                      </Badge>
                      <Badge variant="secondary">{selectedStaffTally.totals.appointmentCount} paid bookings</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-[32rem] overflow-auto" tabIndex={0} role="region" aria-label={`${reportMode} payments tally for ${selectedStaffTally.staff.name}`}>
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead className="sticky top-0 z-10 border-b bg-muted/95 text-[10px] uppercase text-muted-foreground backdrop-blur">
                        <tr>
                          <th className="px-4 py-3">{reportMode === 'monthly' ? 'Date' : 'Month'}</th>
                          <th className="px-4 py-3 text-right">Paid bookings</th>
                          <th className="px-4 py-3 text-right">Total earning</th>
                          <th className="bg-amber-500/5 px-4 py-3 text-right text-amber-700 dark:text-amber-300">Admin share</th>
                          <th className="bg-emerald-500/5 px-4 py-3 text-right text-emerald-700 dark:text-emerald-300">Staff share</th>
                          <th className="bg-rose-500/5 px-4 py-3 text-right text-rose-700 dark:text-rose-300">Staff expenses</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {selectedStaffTally.rows.map(row => (
                          <tr key={row.key} className="hover:bg-muted/30">
                            <td className="px-4 py-2.5 font-semibold">{row.label}</td>
                            <td className="px-4 py-2.5 text-right">{row.appointmentCount}</td>
                            <td className="px-4 py-2.5 text-right font-bold">₹{row.totalEarning.toLocaleString('en-IN')}</td>
                            <td className="bg-amber-500/5 px-4 py-2.5 text-right">₹{row.adminShare.toLocaleString('en-IN')}</td>
                            <td className="bg-emerald-500/5 px-4 py-2.5 text-right">₹{row.staffShare.toLocaleString('en-IN')}</td>
                            <td className="bg-rose-500/5 px-4 py-2.5 text-right">₹{row.expenses.toLocaleString('en-IN')}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 border-t-2 bg-background font-bold shadow-[0_-4px_10px_rgba(15,23,42,0.06)]">
                        <tr>
                          <td className="px-4 py-3">{reportMode === 'monthly' ? 'Month total' : 'Year total'}</td>
                          <td className="px-4 py-3 text-right">{selectedStaffTally.totals.appointmentCount}</td>
                          <td className="px-4 py-3 text-right">₹{selectedStaffTally.totals.totalEarning.toLocaleString('en-IN')}</td>
                          <td className="bg-amber-500/10 px-4 py-3 text-right text-amber-700 dark:text-amber-300">₹{selectedStaffTally.totals.adminShare.toLocaleString('en-IN')}</td>
                          <td className="bg-emerald-500/10 px-4 py-3 text-right text-emerald-700 dark:text-emerald-300">₹{selectedStaffTally.totals.staffShare.toLocaleString('en-IN')}</td>
                          <td className="bg-rose-500/10 px-4 py-3 text-right text-rose-700 dark:text-rose-300">₹{selectedStaffTally.totals.expenses.toLocaleString('en-IN')}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-2 border-slate-300 shadow-md dark:border-slate-700">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CreditCard className="h-4 w-4 text-amber-500" />
                    {reportMode === 'monthly' ? 'Monthly' : 'Yearly'} Settlement Summary — {selectedStaffTally.staff.name}
                  </CardTitle>
                  <CardDescription className="text-xs">Calculated with the same split and expense rules used in Payments Tally.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6">
                  {[
                    ['Total earnings', selectedStaffTally.totals.totalEarning, 'slate'],
                    ['Admin base share', selectedStaffTally.totals.adminShare, 'amber'],
                    ['Staff gross share', selectedStaffTally.totals.staffShare, 'emerald'],
                    ['Expense deduction', selectedStaffTally.totals.expenses, 'rose'],
                    ['Loan recovery', selectedStaffTally.loanDeduction, 'violet'],
                    [selectedStaffTally.staffType === 'ADMIN_STAFF' ? 'Net admin retained' : 'Final staff payment', selectedStaffTally.staffType === 'ADMIN_STAFF' ? selectedStaffTally.finalAdminCommission : selectedStaffTally.finalStaffPayment, 'blue'],
                  ].map(([label, value, tone]) => (
                    <div key={String(label)} className={cn(
                      'min-h-24 rounded-xl border p-3',
                      tone === 'amber' && 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20',
                      tone === 'emerald' && 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20',
                      tone === 'rose' && 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/20',
                      tone === 'violet' && 'border-violet-200 bg-violet-50/70 dark:border-violet-900 dark:bg-violet-950/20',
                      tone === 'blue' && 'border-blue-200 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/20',
                      tone === 'slate' && 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/30',
                    )}>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-2 text-lg font-black text-foreground">₹{Number(value).toLocaleString('en-IN')}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No staff members found for this branch.</div>
          )}
        </section>
      )}

      {/* Main Report Preview Content */}
      <div className="space-y-6">
        {/* Executive Summary Grid (With Expenses & Net Revenue) */}
        <div className="rounded-2xl border-2 border-slate-300 dark:border-slate-700 p-6 bg-card shadow-md relative overflow-hidden">
          <div className="flex justify-between items-center mb-5">
            <div>
              <h3 className="text-lg font-bold flex items-center gap-2">
                Executive Financial Summary
              </h3>
              <p className="text-xs text-muted-foreground">
                Revenue, expenses, net revenue & operational KPIs for {filteredData.periodLabel}
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-bold px-3 py-1 border-2 border-amber-500/50 text-amber-500">
              {filteredData.periodLabel} ({reportMode.toUpperCase()})
            </Badge>
          </div>

          <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
            {/* Total Revenue */}
            <div className="bg-emerald-50 dark:bg-emerald-950/20 p-4 rounded-xl border-2 border-emerald-300 dark:border-emerald-800">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Total Revenue</p>
              <p className="text-xl font-black text-foreground mt-1">₹{filteredData.stats.totalRevenue.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Paid billing + paid store sales · Selected branch</p>
            </div>

            {/* Total Expenses */}
            <div className="bg-rose-50 dark:bg-rose-950/20 p-4 rounded-xl border-2 border-rose-300 dark:border-rose-800">
              <p className="text-xs font-bold text-rose-700 dark:text-rose-400">Total Expenses</p>
              <p className="text-xl font-black text-foreground mt-1">₹{filteredData.expensesBreakdown.totalExpenses.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Salaries, Rent, Bills, Materials</p>
            </div>

            {/* Net Revenue */}
            <div className={`p-4 rounded-xl border-2 ${
              filteredData.expensesBreakdown.netRevenue >= 0
                ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                : 'bg-red-50 dark:bg-red-950/20 border-red-300 dark:border-red-800'
            }`}>
              <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Net Revenue (Profit)</p>
              <p className={`text-xl font-black mt-1 ${filteredData.expensesBreakdown.netRevenue >= 0 ? 'text-amber-600 dark:text-amber-400' : 'text-red-500'}`}>
                ₹{filteredData.expensesBreakdown.netRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1">{filteredData.expensesBreakdown.profitMargin}% Profit Margin</p>
            </div>

            {/* Completed Appointments */}
            <div className="bg-blue-50 dark:bg-blue-950/20 p-4 rounded-xl border-2 border-blue-300 dark:border-blue-800">
              <p className="text-xs font-bold text-blue-700 dark:text-blue-400">Appointments</p>
              <p className="text-xl font-black text-foreground mt-1">{filteredData.stats.completedAppointments}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Completed visits</p>
            </div>

            {/* Total Billing Transactions */}
            <div className="bg-purple-50 dark:bg-purple-950/20 p-4 rounded-xl border-2 border-purple-300 dark:border-purple-800">
              <p className="text-xs font-bold text-purple-700 dark:text-purple-400">Transactions</p>
              <p className="text-xl font-black text-foreground mt-1">{filteredData.stats.totalTransactions}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Billing + Store orders</p>
            </div>

            {/* Conversion Rate */}
            <div className="bg-yellow-50 dark:bg-yellow-950/20 p-4 rounded-xl border-2 border-yellow-300 dark:border-yellow-800">
              <p className="text-xs font-bold text-yellow-700 dark:text-yellow-400">Conversion Rate</p>
              <p className="text-xl font-black text-foreground mt-1">{filteredData.stats.conversionRate.toFixed(1)}%</p>
              <p className="text-[10px] text-muted-foreground mt-1">Completed / Booked</p>
            </div>
          </div>
        </div>

        {/* Expenses Breakdown Section Card */}
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Calculator className="h-5 w-5 text-amber-500" /> Operational Expenses Section
              </CardTitle>
              <CardDescription className="text-xs">
                Detailed breakdown of operational expenses calculated for {filteredData.periodLabel}
              </CardDescription>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground font-semibold">Total Expenses</p>
              <p className="text-lg font-black text-rose-500">₹{filteredData.expensesBreakdown.totalExpenses.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="p-3.5 rounded-xl bg-muted/40 border-2 border-slate-300 dark:border-slate-700">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-500 mb-1">
                  <UserCheck className="h-4 w-4" /> Staff Salaries
                </div>
                <p className="text-lg font-black text-foreground">₹{filteredData.expensesBreakdown.salaries.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Fixed staff payouts</p>
              </div>

              <div className="p-3.5 rounded-xl bg-muted/40 border-2 border-slate-300 dark:border-slate-700">
                <div className="flex items-center gap-2 text-xs font-semibold text-yellow-500 mb-1">
                  <Zap className="h-4 w-4" /> Electricity Bill
                </div>
                <p className="text-lg font-black text-foreground">₹{filteredData.expensesBreakdown.electricity.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Utility electricity charge</p>
              </div>

              <div className="p-3.5 rounded-xl bg-muted/40 border-2 border-slate-300 dark:border-slate-700">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-500 mb-1">
                  <Building2 className="h-4 w-4" /> Shop Rent
                </div>
                <p className="text-lg font-black text-foreground">₹{filteredData.expensesBreakdown.shopRent.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Commercial premises rent</p>
              </div>

              <div className="p-3.5 rounded-xl bg-muted/40 border-2 border-slate-300 dark:border-slate-700">
                <div className="flex items-center gap-2 text-xs font-semibold text-purple-500 mb-1">
                  <Boxes className="h-4 w-4" /> Material Cost
                </div>
                <p className="text-lg font-black text-foreground">₹{filteredData.expensesBreakdown.materialCost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Autofetched inventory restock</p>
              </div>

              <div className="p-3.5 rounded-xl bg-muted/40 border-2 border-slate-300 dark:border-slate-700">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-500 mb-1">
                  <ReceiptText className="h-4 w-4" /> Miscellaneous
                </div>
                <p className="text-lg font-black text-foreground">₹{filteredData.expensesBreakdown.miscCost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Custom operational costs</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Tally & Billing Records Table */}
        <div className="rounded-2xl border-2 border-slate-300 dark:border-slate-700 p-3 sm:p-6 bg-card shadow-md">
          <div className="flex justify-between items-center mb-3 sm:mb-4">
            <h3 className="text-sm sm:text-base font-bold">Tally & Billing Records</h3>
            <Badge variant="outline" className="text-[10px] sm:text-xs font-bold border-2 border-slate-300 dark:border-slate-700">{filteredData.periodLabel}</Badge>
          </div>

          {/* Mobile Compact Cards Feed (Smartphone < 768px) */}
          <div className="block md:hidden space-y-2.5">
            {filteredData.tallyRecords.length > 0 ? (
              filteredData.tallyRecords.map((record, idx) => {
                const isCompleted = record.status === 'completed';
                const isCancelled = record.status === 'cancelled';

                return (
                  <div
                    key={`report-record-${idx}`}
                    className={cn(
                      "p-3 rounded-xl border-2 space-y-2 shadow-xs bg-card transition-all",
                      isCancelled 
                        ? "border-rose-400/80 bg-rose-50/60 dark:bg-rose-950/25 border-l-4 border-l-rose-500" 
                        : "border-slate-200 dark:border-slate-700"
                    )}
                  >
                    {/* Header: Date/Time + Status Badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        <span>
                          {record.date ? (
                            <>
                              <span>{format(new Date(record.date), 'dd MMM')}</span>
                              <span className="text-muted-foreground mx-1">•</span>
                            </>
                          ) : null}
                          <span>{record.time}</span>
                        </span>
                      </div>
                      <Badge 
                        variant={isCompleted ? 'default' : isCancelled ? 'destructive' : 'secondary'} 
                        className={cn(
                          "text-[10px] px-2 py-0.5 font-bold uppercase",
                          isCompleted && "bg-emerald-600 text-white",
                          isCancelled && "bg-rose-600 text-white"
                        )}
                      >
                        {record.status}
                      </Badge>
                    </div>

                    {/* Customer & Stylist */}
                    <div className="flex items-start justify-between gap-2 pt-1 border-t border-border/50 text-xs">
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground block">Customer</span>
                        <span className={cn("font-bold text-foreground truncate block", isCancelled && "text-rose-900 dark:text-rose-200")}>
                          {record.customerName}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground block">Stylist</span>
                        <span className="font-semibold text-foreground truncate block">
                          {record.staffName || '—'}
                        </span>
                      </div>
                    </div>

                    {/* Services Rendered */}
                    {record.services && (
                      <div className="bg-muted/30 dark:bg-muted/15 p-2 rounded-lg text-xs">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground block mb-0.5">Services</span>
                        <p className="text-[11px] text-foreground font-medium line-clamp-2">
                          {record.services}
                        </p>
                      </div>
                    )}

                    {/* Footer: Payment Method & Net Amount */}
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50 text-xs">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground font-semibold">Method:</span>
                        <Badge variant="outline" className="capitalize text-[10px] font-bold px-1.5 py-0 bg-muted/40">
                          {record.paymentMethod}
                        </Badge>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-muted-foreground mr-1">Net Amount:</span>
                        <span className={cn(
                          "text-sm font-black",
                          isCancelled ? "text-rose-600 dark:text-rose-400 line-through" : isCompleted ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"
                        )}>
                          ₹{record.amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-8 text-center text-muted-foreground text-xs border border-dashed rounded-xl">
                No billing records found for {filteredData.periodLabel}
              </div>
            )}
          </div>

          {/* Desktop Table View (Tablet & Desktop >= 768px) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/60 uppercase text-[10px] font-bold text-foreground border-b-2 border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Staff</th>
                  <th className="py-2.5 px-3">Services</th>
                  <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredData.tallyRecords.length > 0 ? (
                  filteredData.tallyRecords.map((record, idx) => (
                    <tr key={idx} className="hover:bg-muted/30">
                      <td className="py-2.5 px-3 font-medium">{record.time}</td>
                      <td className="py-2.5 px-3 font-bold">{record.customerName}</td>
                      <td className="py-2.5 px-3 font-medium">{record.staffName || '-'}</td>
                      <td className="py-2.5 px-3 max-w-xs truncate">{record.services}</td>
                      <td className="py-2.5 px-3 text-right font-black">₹{record.amount}</td>
                      <td className="py-2.5 px-3 font-medium">{record.paymentMethod}</td>
                      <td className="py-2.5 px-3">
                        <Badge variant={record.status === 'completed' ? 'default' : 'secondary'} className="text-[10px]">
                          {record.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">
                      No billing records found for {filteredData.periodLabel}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Analytics Grid */}
        <div className="grid gap-6">
          {/* Service Revenue */}
          <Card className="border-border/60 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Service Revenue Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredData.analytics.serviceRevenue.length > 0 ? (
                filteredData.analytics.serviceRevenue.map((service, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{service.name}</span>
                      <span className="font-bold">₹{service.revenue.toFixed(0)}</span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div 
                        className="bg-amber-500 h-2 rounded-full" 
                        style={{
                          width: `${filteredData.stats.totalRevenue > 0 ? (service.revenue / filteredData.stats.totalRevenue) * 100 : 0}%`,
                          maxWidth: '100%'
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-muted-foreground">No service revenue recorded for this period.</p>
              )}
            </CardContent>
          </Card>

        </div>
      </div>
        </>
      )}
    </div>
  );
}
