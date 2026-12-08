import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStaff, type Employee, type StaffType } from '@/contexts/StaffContext';
import { useAppointments, Appointment } from '@/contexts/AppointmentsContext';
import { useCustomers } from '@/contexts/CustomersContext';
import { useServices } from '@/contexts/ServicesContext';
import { createId, getActiveShopIdSync, subscribeToActiveShop, isManagerShopLocked } from '@/services/salonDataService';
import {
  StaffDailyExpense,
  fetchStaffExpenses,
  createStaffExpense,
  updateStaffExpense,
  deleteStaffExpense,
  subscribeToStaffExpenses
} from '@/services/staffExpenseService';
import StaffCreditModal from '@/components/staff/StaffCreditModal';
import {
  Coins,
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  Edit3,
  Save,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Store,
  User,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  X,
  CreditCard,
  Receipt,
  Sparkles,
  Banknote,
  DollarSign,
  TrendingUp,
  Percent,
  Check,
  Crown,
  ShieldCheck,
  Shield,
  Phone
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { settlePaymentTallyMonth } from '@/services/paymentTallySettlement';

const EXPENSE_CATEGORIES = [
  'Food / Meals',
  'Travel / Transport',
  'Tools / Supplies',
  'Cash Advance',
  'Medical / Personal',
  'Other'
];

const formatShortAppointmentNumber = (appointmentId: string) => {
  const compactId = String(appointmentId || '').replace(/[^a-z0-9]/gi, '');
  const shortSuffix = compactId.slice(-4).toUpperCase();

  return shortSuffix ? `#GS-APT-${shortSuffix}` : '#GS-APT';
};

export default function PaymentsTally() {
  const { employees } = useStaff();
  const { appointments } = useAppointments();
  const { customers } = useCustomers();
  const { services } = useServices();

  // Expanded date dropdown for appointments
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [showAllBranchForDate, setShowAllBranchForDate] = useState<boolean>(false);

  const toggleDateDropdown = (dateStr: string) => {
    if (expandedDate === dateStr) {
      setExpandedDate(null);
      setShowAllBranchForDate(false);
    } else {
      setExpandedDate(dateStr);
      setShowAllBranchForDate(false);
    }
  };

  // Active shop tracking
  const [activeShopId, setActiveShopId] = useState<number>(() => getActiveShopIdSync());
  useEffect(() => {
    return subscribeToActiveShop((newId) => setActiveShopId(newId));
  }, []);

  // Filter staff by active shop
  const shopStaff = useMemo(() => {
    return employees.filter(e => Number(e.shopId || 1) === activeShopId);
  }, [employees, activeShopId]);

  // Selected staff state (default to first staff member)
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  useEffect(() => {
    if (shopStaff.length > 0) {
      if (!selectedStaffId || !shopStaff.some(s => s.id === selectedStaffId)) {
        setSelectedStaffId(shopStaff[0].id);
      }
    } else {
      setSelectedStaffId('');
    }
  }, [shopStaff, selectedStaffId]);

  const selectedStaff = useMemo(() => {
    return shopStaff.find(s => s.id === selectedStaffId) || shopStaff[0] || null;
  }, [shopStaff, selectedStaffId]);

  // Mobile staff detail dialog state
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState<boolean>(false);
  const [mobileEarningsFilter, setMobileEarningsFilter] = useState<'active' | 'all'>('active');

  // Month & Year state
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1); // 1-12
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);

  const tallyAnchorRef = useRef<HTMLDivElement>(null);
  const tallyScrollerRef = useRef<HTMLDivElement>(null);
  const [tallyScrollTravel, setTallyScrollTravel] = useState(0);

  const monthYearString = useMemo(() => {
    return `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  }, [selectedYear, selectedMonth]);

  const monthName = useMemo(() => {
    return new Date(selectedYear, selectedMonth - 1, 1).toLocaleString('default', { month: 'long' });
  }, [selectedYear, selectedMonth]);

  const monthOptions = useMemo(() => (
    Array.from({ length: 12 }, (_, index) => ({
      value: index + 1,
      label: new Date(2000, index, 1).toLocaleString('default', { month: 'short' }),
      fullLabel: new Date(2000, index, 1).toLocaleString('default', { month: 'long' }),
    }))
  ), []);

  useEffect(() => {
    const anchor = tallyAnchorRef.current;
    const scroller = tallyScrollerRef.current;
    if (!anchor || !scroller) return;
    let frame = 0;
    const canDock = () => window.matchMedia('(min-width: 768px)').matches && anchor.clientWidth > 900;
    const update = () => {
      if (!canDock()) {
        setTallyScrollTravel(0);
        scroller.scrollTop = 0;
        return;
      }
      const travel = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      setTallyScrollTravel(previous => previous === travel ? previous : travel);
      const headerHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-height')) || 60;
      scroller.scrollTop = Math.min(travel, Math.max(0, headerHeight - anchor.getBoundingClientRect().top));
    };
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(anchor);
    observer.observe(scroller);
    const table = scroller.querySelector('table');
    if (table) observer.observe(table);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    scheduleUpdate();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, []);

  // Days in selected month
  const daysInMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth, 0).getDate();
  }, [selectedYear, selectedMonth]);

  // Staff expenses state
  const [expenses, setExpenses] = useState<StaffDailyExpense[]>([]);
  const [isLoadingExpenses, setIsLoadingExpenses] = useState<boolean>(false);

  const expenseScope = useRef('');
  expenseScope.current = `${activeShopId}:${selectedStaff?.id || ""}:${monthYearString}`;
  const expenseRequest = useRef(0);
  const loadExpenses = async () => {
    const scope = expenseScope.current, request = ++expenseRequest.current;
    const current = () => scope === expenseScope.current && request === expenseRequest.current;
    if (!selectedStaff) { setExpenses([]); setIsLoadingExpenses(false); return; }
    setIsLoadingExpenses(true);
    setExpenses([]);
    try {
      const data = await fetchStaffExpenses(activeShopId, selectedStaff.id, monthYearString);
      if (current()) setExpenses(data);
    } catch (error) {
      if (current()) toast.error(error instanceof Error ? error.message : 'Could not load saved expenses.');
    } finally {
      if (current()) setIsLoadingExpenses(false);
    }
  };

  useEffect(() => {
    loadExpenses();
    const unsubscribe = subscribeToStaffExpenses(() => loadExpenses());
    return () => { expenseRequest.current++; unsubscribe(); };
  }, [activeShopId, selectedStaff?.id, monthYearString]);

  // Daily Expense Entry Form State
  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const [expenseDate, setExpenseDate] = useState<string>(todayStr);
  const [expenseAmount, setExpenseAmount] = useState<string>('');
  const [expenseCategory, setExpenseCategory] = useState<string>('Food / Meals');
  const [expenseNote, setExpenseNote] = useState<string>('');
  const [isSubmittingExpense, setIsSubmittingExpense] = useState<boolean>(false);
  const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState<boolean>(false);

  const openExpenseDialogForDate = (date: string) => {
    setExpenseDate(date);
    setExpenseAmount('');
    setExpenseNote('');
    setIsExpenseDialogOpen(true);
  };

  // Edit Expense Dialog State
  const [editingExpense, setEditingExpense] = useState<StaffDailyExpense | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');

  // Settlement Confirmation Dialog
  const [isSettleModalOpen, setIsSettleModalOpen] = useState<boolean>(false);
  const [settleLoanDeduction, setSettleLoanDeduction] = useState<boolean>(true);
  const [settleExpenseDeduction, setSettleExpenseDeduction] = useState<boolean>(true);
  const [isSettling, setIsSettling] = useState(false);
  const settlementRequestId = useRef<string | null>(null);
  const [settlementSuccessReceipt, setSettlementSuccessReceipt] = useState<{
    staffName: string;
    staffType: StaffType;
    month: string;
    totalEarnings: number;
    adminShare: number;
    staffGrossCommission: number;
    deductedExpenses: number;
    recoveredLoan: number;
    carriedExpenses: number;
    carriedLoan: number;
    finalStaffPayment: number;
    finalAdminCommission: number;
    settledAt: string;
  } | null>(null);

  // Staff Credit Modal trigger
  const [creditModalStaff, setCreditModalStaff] = useState<Employee | null>(null);

  // Quick month navigators
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(prev => prev - 1);
    } else {
      setSelectedMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(prev => prev + 1);
    } else {
      setSelectedMonth(prev => prev + 1);
    }
  };

  // Handle Add Expense
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff) {
      toast.error('Please select a staff member first.');
      return;
    }

    const amountNum = parseFloat(expenseAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid expense amount greater than ₹0.');
      return;
    }

    if (!expenseDate) {
      toast.error('Please select an expense date.');
      return;
    }

    setIsSubmittingExpense(true);
    try {
      await createStaffExpense({
        shopId: activeShopId,
        staffId: selectedStaff.id,
        staffName: selectedStaff.name,
        date: expenseDate,
        amount: amountNum,
        category: expenseCategory,
        note: expenseNote.trim() || undefined
      });

      toast.success(`Expense of ₹${amountNum.toLocaleString('en-IN')} logged for ${selectedStaff.name}!`);
      setExpenseAmount('');
      setExpenseNote('');
      setIsExpenseDialogOpen(false);
      loadExpenses();
    } catch (err: unknown) {
      toast.error('Failed to save expense: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setIsSubmittingExpense(false);
    }
  };

  // Open Edit Expense Modal
  const handleOpenEdit = (exp: StaffDailyExpense) => {
    setEditingExpense(exp);
    setEditAmount(String(exp.amount));
    setEditCategory(exp.category);
    setEditNote(exp.note || '');
    setEditDate(exp.date);
  };

  // Save Edited Expense
  const handleSaveEdit = async () => {
    if (!editingExpense) return;
    const amountNum = parseFloat(editAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid expense amount.');
      return;
    }

    try {
      await updateStaffExpense(editingExpense.id, {
        amount: amountNum,
        category: editCategory,
        note: editNote.trim() || undefined,
        date: editDate
      });
      toast.success('Expense updated successfully.');
      setEditingExpense(null);
      loadExpenses();
    } catch (err: unknown) {
      toast.error('Failed to update expense: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  // Delete Expense
  const handleDeleteExpense = async (id: string, amount: number) => {
    if (!window.confirm(`Are you sure you want to delete this expense of ₹${amount.toLocaleString('en-IN')}?`)) {
      return;
    }
    try {
      await deleteStaffExpense(id, activeShopId);
      toast.success('Expense deleted.');
      loadExpenses();
    } catch (err: unknown) {
      toast.error('Failed to delete expense: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  // Compute Daily Rows from real appointments and logged expenses
  const dailyRows = useMemo(() => {
    if (!selectedStaff) return [];

    const rows = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${monthYearString}-${dayStr}`;
      const dayDate = new Date(selectedYear, selectedMonth - 1, day);
      const dayName = dayDate.toLocaleDateString('en-IN', { weekday: 'short' });
      const formattedDate = `${dayStr} ${monthName.slice(0, 3)} (${dayName})`;

      // All appointments for this day and this staff member (scheduled, completed, etc., excluding cancelled)
      const dayStaffApts = appointments.filter(apt => {
        if (apt.date !== dateStr) return false;
        if (apt.status === 'cancelled') return false;
        if (apt.shopId && Number(apt.shopId) !== activeShopId) return false;

        // Match staff by ID or name or username
        const idMatch = String(apt.employeeId || '') === String(selectedStaff.id);
        const nameMatch = selectedStaff.name && (
          String(apt.employeeId || '').toLowerCase() === selectedStaff.name.toLowerCase() ||
          String(apt.employeeName || '').toLowerCase() === selectedStaff.name.toLowerCase()
        );
        const userMatch = selectedStaff.userName && String(apt.employeeId || '').toLowerCase() === selectedStaff.userName.toLowerCase();
        return idMatch || nameMatch || userMatch;
      });

      // All branch appointments for this day (in case manager wants to see all branch activity)
      const dayShopApts = appointments.filter(apt => {
        if (apt.date !== dateStr) return false;
        if (apt.status === 'cancelled') return false;
        if (apt.shopId && Number(apt.shopId) !== activeShopId) return false;
        return true;
      });

      // Eligible appointments for tally revenue calculation (completed / paid)
      const matchingApts = dayStaffApts.filter(apt => {
        return !apt.paymentReconciliationRequired && Number(apt.paidAmount || 0) > 0;
      });

      // Total daily earning from eligible bookings
      const totalDailyEarning = matchingApts.reduce((sum, apt) => {
        const amt = Number(apt.paidAmount || 0);
        return sum + amt;
      }, 0);

      // Split rules based on staffType:
      // ADMIN_STAFF: 100% of eligible revenue belongs to Admin, 0% Staff cut
      // MANAGER_STAFF: 100% of eligible revenue belongs to Manager, 0% Admin cut
      // REGULAR_STAFF: 55% Admin / 45% Staff split
      const staffType = selectedStaff.staffType || 'REGULAR_STAFF';
      let adminDailyShare = 0;
      let staffDailyShare = 0;

      if (staffType === 'ADMIN_STAFF') {
        adminDailyShare = totalDailyEarning;
        staffDailyShare = 0;
      } else if (staffType === 'MANAGER_STAFF') {
        adminDailyShare = 0;
        staffDailyShare = totalDailyEarning;
      } else {
        adminDailyShare = Math.round(totalDailyEarning * 0.55);
        staffDailyShare = totalDailyEarning - adminDailyShare;
      }

      // Expenses for this day
      // A carried expense keeps its original audit date but is presented on the
      // first day of the month it was deferred into so monthly totals stay exact.
      const dayExpenses = expenses.filter(e => e.date === dateStr || (day === 1 && e.deferredToMonth === `${monthYearString}-01`));
      const totalDailyExpenses = dayExpenses.reduce((sum, e) => sum + e.amount, 0);

      rows.push({
        day,
        dateStr,
        formattedDate,
        dayName,
        isToday: dateStr === todayStr,
        appointmentCount: dayStaffApts.length,
        appointments: dayStaffApts,
        allShopAppointments: dayShopApts,
        totalDailyEarning,
        adminDailyShare,
        staffDailyShare,
        totalDailyExpenses,
        expensesCount: dayExpenses.length,
        dayExpenses
      });
    }

    return rows;
  }, [selectedStaff, daysInMonth, monthYearString, monthName, appointments, expenses, selectedYear, selectedMonth, todayStr]);

  // Monthly Aggregated Totals
  const monthTotals = useMemo(() => {
    const totalEarnings = dailyRows.reduce((sum, r) => sum + r.totalDailyEarning, 0);
    const totalAdminShare = dailyRows.reduce((sum, r) => sum + r.adminDailyShare, 0);
    const totalStaffShare = dailyRows.reduce((sum, r) => sum + r.staffDailyShare, 0);
    const totalExpenses = dailyRows.reduce((sum, r) => sum + r.totalDailyExpenses, 0);
    const totalAppointments = dailyRows.reduce((sum, r) => sum + r.appointmentCount, 0);

    return {
      totalEarnings,
      totalAdminShare,
      totalStaffShare,
      totalExpenses,
      totalAppointments
    };
  }, [dailyRows]);

  // Mobile filtered daily rows for detail dialog
  const displayedMobileRows = useMemo(() => {
    if (mobileEarningsFilter === 'all') return dailyRows;
    return dailyRows.filter(r => r.totalDailyEarning > 0 || r.totalDailyExpenses > 0 || r.appointmentCount > 0);
  }, [dailyRows, mobileEarningsFilter]);

  // Outstanding Owner Credits / Loan for selected staff
  const staffOutstandingCredits = selectedStaff?.credits || 0;
  const staffType = selectedStaff?.staffType || 'REGULAR_STAFF';

  // Monthly Settlement Calculations adapted to Special Staff Types
  let staffGrossCommission = 0;
  let netCommissionAfterExpenses = 0;
  let applicableLoanDeduction = 0;
  let finalStaffPayment = 0;
  let finalAdminCommission = 0;

  if (staffType === 'ADMIN_STAFF') {
    // Admin owns 100% of eligible earnings
    staffGrossCommission = 0;
    netCommissionAfterExpenses = Math.max(0, monthTotals.totalEarnings - monthTotals.totalExpenses);
    applicableLoanDeduction = Math.min(staffOutstandingCredits, netCommissionAfterExpenses);
    finalStaffPayment = 0;
    // Net Admin Retained Revenue = Total Earnings minus logged expenses minus recovered loan
    finalAdminCommission = Math.max(0, monthTotals.totalEarnings - monthTotals.totalExpenses - applicableLoanDeduction);
  } else if (staffType === 'MANAGER_STAFF') {
    // Manager receives 100% of service earnings, Admin receives 0% commission deduction
    staffGrossCommission = monthTotals.totalStaffShare; // 100% of total
    netCommissionAfterExpenses = Math.max(0, staffGrossCommission - monthTotals.totalExpenses);
    applicableLoanDeduction = Math.min(staffOutstandingCredits, netCommissionAfterExpenses);
    finalStaffPayment = Math.max(0, staffGrossCommission - monthTotals.totalExpenses - staffOutstandingCredits);
    // Final Admin Commission = 0% from services + reimbursed expenses + recovered loan
    finalAdminCommission = monthTotals.totalAdminShare + monthTotals.totalExpenses + applicableLoanDeduction;
  } else {
    // REGULAR_STAFF: 55% Admin / 45% Staff
    staffGrossCommission = monthTotals.totalStaffShare; // 45%
    netCommissionAfterExpenses = Math.max(0, staffGrossCommission - monthTotals.totalExpenses);
    applicableLoanDeduction = Math.min(staffOutstandingCredits, netCommissionAfterExpenses);
    finalStaffPayment = Math.max(0, staffGrossCommission - monthTotals.totalExpenses - staffOutstandingCredits);
    finalAdminCommission = monthTotals.totalAdminShare + monthTotals.totalExpenses + applicableLoanDeduction;
  }

  const remainingLoanBalance = staffOutstandingCredits - applicableLoanDeduction;
  const settlementExpenseDeduction = settleExpenseDeduction ? monthTotals.totalExpenses : 0;
  const settlementCommissionAvailable = Math.max(0, (staffType === 'ADMIN_STAFF' ? monthTotals.totalEarnings : staffGrossCommission) - settlementExpenseDeduction);
  const settlementLoanDeduction = settleLoanDeduction ? Math.min(staffOutstandingCredits, settlementCommissionAvailable) : 0;
  const settlementStaffPayment = staffType === 'ADMIN_STAFF' ? 0 : Math.max(0, staffGrossCommission - settlementExpenseDeduction - settlementLoanDeduction);
  const settlementAdminCommission = staffType === 'ADMIN_STAFF'
    ? Math.max(0, monthTotals.totalEarnings - settlementExpenseDeduction - settlementLoanDeduction)
    : monthTotals.totalAdminShare + settlementExpenseDeduction + settlementLoanDeduction;

  const openSettlementModal = () => {
    settlementRequestId.current = null;
    setSettleExpenseDeduction(true);
    setSettleLoanDeduction(true);
    setIsSettleModalOpen(true);
  };

  // Handle Settle Month Execution
  const handleExecuteSettlement = async () => {
    if (!selectedStaff || isSettling) return;
    const requestId = settlementRequestId.current || createId();
    settlementRequestId.current = requestId;
    setIsSettling(true);
    try {
    await settlePaymentTallyMonth({ requestId, shopId: activeShopId, staffId: selectedStaff.id, month: monthYearString,
      carryExpenses: !settleExpenseDeduction, carryLoan: !settleLoanDeduction || settlementLoanDeduction === 0, expenseAmount: monthTotals.totalExpenses,
      loanAmount: settlementLoanDeduction, creditRevision: selectedStaff.creditRevision || 0 });

    const receipt = {
      staffName: selectedStaff.name,
      staffType,
      month: `${monthName} ${selectedYear}`,
      totalEarnings: monthTotals.totalEarnings,
      adminShare: monthTotals.totalAdminShare,
      staffGrossCommission,
      deductedExpenses: settlementExpenseDeduction,
      recoveredLoan: settlementLoanDeduction,
      carriedExpenses: settleExpenseDeduction ? 0 : monthTotals.totalExpenses,
      carriedLoan: settleLoanDeduction && settlementLoanDeduction > 0 ? 0 : staffOutstandingCredits,
      finalStaffPayment: settlementStaffPayment,
      finalAdminCommission: settlementAdminCommission,
      settledAt: new Date().toLocaleString('en-IN')
    };

    setSettlementSuccessReceipt(receipt);
    setIsSettleModalOpen(false);
    settlementRequestId.current = null;
    await loadExpenses();
    toast.success(`Payout summary generated for ${selectedStaff.name}!`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Settlement failed. Nothing was recorded.'); }
    finally { setIsSettling(false); }
  };

  return (
    <div className="min-w-0 max-w-7xl mx-auto space-y-6 pb-16">
      {/* 1. Header & Navigation Context */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="min-w-0 lg:flex-1">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-2.5 whitespace-nowrap">
              <span className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-xs">
                <Coins className="h-6 w-6 stroke-[2.5]" />
              </span>
              Payments Tally
            </h1>
            <Badge variant="outline" className="hidden xl:inline-flex shrink-0 whitespace-nowrap bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 text-xs py-0.5 px-2.5 font-semibold">
              {isManagerShopLocked() ? 'Branch Staff Settlement & Tally' : 'Admin Commission & Staff Settlement'}
            </Badge>
          </div>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground lg:text-sm">
            Track daily appointments earnings (55% Admin / 45% Staff), log daily expenses, recover staff loans, and calculate monthly settlements.
          </p>
        </div>

        {/* Month & Year Calendar Selector */}
        <div className="inline-flex shrink-0 items-center gap-1.5 p-1 bg-card border-2 border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
          <Button
            variant="ghost"
            size="icon"
            onClick={handlePrevMonth}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            title="Previous Month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Popover open={isMonthPickerOpen} onOpenChange={setIsMonthPickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex min-h-8 min-w-[154px] items-center justify-center gap-2 rounded-lg px-2 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                aria-label={`Choose month. Currently ${monthName} ${selectedYear}`}
                title="Choose month"
              >
                <CalendarIcon className="h-4 w-4 text-amber-500" />
                <span className="text-xs sm:text-sm font-bold text-center">
                  {monthName} {selectedYear}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="center" className="w-72 rounded-xl p-3">
              <div className="mb-3 flex items-center justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => setSelectedYear(year => year - 1)}
                  aria-label="Previous year"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <p className="text-sm font-extrabold text-foreground">{selectedYear}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => setSelectedYear(year => year + 1)}
                  aria-label="Next year"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={`Months in ${selectedYear}`}>
                {monthOptions.map(option => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(option.value);
                      setIsMonthPickerOpen(false);
                    }}
                    className={cn(
                      'min-h-11 rounded-lg border px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500',
                      selectedMonth === option.value
                        ? 'border-amber-500 bg-amber-500 text-amber-950 shadow-sm'
                        : 'border-border/70 bg-background text-foreground hover:border-amber-500/60 hover:bg-amber-500/10'
                    )}
                    aria-label={`${option.fullLabel} ${selectedYear}`}
                    aria-pressed={selectedMonth === option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleNextMonth}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            title="Next Month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const d = new Date();
              setSelectedMonth(d.getMonth() + 1);
              setSelectedYear(d.getFullYear());
            }}
            className="h-8 text-xs font-semibold ml-1"
          >
            Current Month
          </Button>
        </div>
      </div>

      <div className="contents md:block md:space-y-6">
      {/* 2. Staff Selector Bar (Desktop view - hidden on mobile) */}
      <Card className="payments-tally-desktop-staff hidden md:block bg-card/95 backdrop-blur-md border-2 border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="bg-muted/30 border-b border-border/60 py-2 px-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-amber-500" />
              <CardTitle className="text-sm font-bold text-foreground">
                Select Staff Member (Shop Branch Staff)
              </CardTitle>
            </div>
            <span className="text-xs text-muted-foreground">
              Showing <strong className="text-amber-600 dark:text-amber-400 font-bold">{shopStaff.length}</strong> staff members for current branch
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-2.5">
          <div className="payments-tally-staff-grid grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-7 gap-1.5">
            {shopStaff.map((emp) => {
              const isSelected = emp.id === selectedStaff?.id;
              const hasLoan = (emp.credits || 0) > 0;
              const empStaffType = emp.staffType || 'REGULAR_STAFF';

              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => setSelectedStaffId(emp.id)}
                  title={`${emp.name} — ${emp.role}`}
                  className={`relative min-w-0 p-2 rounded-xl border text-left transition-colors flex flex-col justify-between gap-1.5 cursor-pointer group ${
                    isSelected
                      ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 text-slate-950 border-amber-500 shadow-md shadow-amber-500/20 ring-2 ring-amber-400/50'
                      : 'bg-background hover:bg-muted/70 text-foreground border-border/60 hover:border-amber-500/50 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Avatar className={`h-8 w-8 border-2 shrink-0 ${isSelected ? 'border-slate-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
                      <AvatarImage src={emp.photo} alt={emp.name} />
                      <AvatarFallback className={isSelected ? 'bg-slate-900 text-amber-300 font-bold' : 'bg-muted text-foreground'}>
                        {(emp.name || 'Staff').split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <p className={`text-xs font-bold truncate ${isSelected ? 'text-slate-950 font-extrabold' : 'text-foreground group-hover:text-amber-600 dark:group-hover:text-amber-400'}`}>
                          {emp.name}
                        </p>
                        {empStaffType === 'ADMIN_STAFF' && (
                          <span className={`inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full ${
                            isSelected ? 'bg-slate-950 text-amber-300' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          }`}>
                            <Crown className="h-2.5 w-2.5" /> <span className="xl:hidden 2xl:inline">Admin</span>
                          </span>
                        )}
                        {empStaffType === 'MANAGER_STAFF' && (
                          <span className={`inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full ${
                            isSelected ? 'bg-indigo-950 text-indigo-200' : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30'
                          }`}>
                            <ShieldCheck className="h-2.5 w-2.5" /> <span className="xl:hidden 2xl:inline">Manager</span>
                          </span>
                        )}
                        {empStaffType === 'REGULAR_STAFF' && (
                          <span className={`inline-flex items-center gap-0.5 text-[9px] font-medium px-1.5 py-0.2 rounded-full ${
                            isSelected ? 'bg-slate-900/30 text-slate-800' : 'bg-muted text-muted-foreground border border-border/60'
                          }`}>
                            <span className="xl:hidden 2xl:inline">Regular</span>
                          </span>
                        )}
                      </div>
                      <p className={`text-[10px] truncate ${isSelected ? 'text-slate-800 font-medium' : 'text-muted-foreground'}`}>
                        {emp.role}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-border/40 gap-1 flex-wrap xl:hidden 2xl:flex">
                    <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-semibold ${
                      isSelected
                        ? 'bg-slate-950 text-slate-100'
                        : 'bg-muted text-muted-foreground'
                    }`}>
                      {empStaffType === 'ADMIN_STAFF' ? '100% Admin' : empStaffType === 'MANAGER_STAFF' ? '100% Manager' : '55% / 45%'}
                    </span>

                    {hasLoan ? (
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-slate-950 text-amber-300 font-bold'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                      }`}>
                        Loan: ₹{(emp.credits || 0).toLocaleString('en-IN')}
                      </span>
                    ) : null}

                    {isSelected && (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-slate-950 bg-white/40 px-1 rounded ml-auto">
                        <Check className="h-3 w-3 stroke-[3]" /> Active
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 2b. Mobile Staff Selection Cards Feed (block md:hidden) */}
      <div className="payments-tally-compact-staff block md:hidden space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <User className="h-4 w-4 text-amber-500" />
            Branch Staff Members ({shopStaff.length})
          </span>
          <span className="text-[10px] text-muted-foreground font-medium">Tap staff to open summary</span>
        </div>

        {shopStaff.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground text-xs border border-dashed rounded-xl p-4 bg-card">
            No staff members found for the current branch.
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5">
            {shopStaff.map((emp) => {
              const isSelected = emp.id === selectedStaff?.id;
              const hasLoan = (emp.credits || 0) > 0;
              const empStaffType = emp.staffType || 'REGULAR_STAFF';

              return (
                <button
                  key={`mobile-staff-${emp.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(emp.id);
                    setIsMobileDetailOpen(true);
                  }}
                  className={cn(
                    "p-3 rounded-xl border-2 text-left transition-all flex flex-col justify-between gap-2.5 shadow-xs cursor-pointer bg-card active:scale-[0.99]",
                    isSelected
                      ? "border-amber-500 bg-amber-500/[0.04] ring-2 ring-amber-400/30"
                      : "border-slate-200 dark:border-slate-800 hover:border-amber-400"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-10 w-10 border-2 border-slate-200 dark:border-slate-700 shrink-0">
                      <AvatarImage src={emp.photo} alt={emp.name} />
                      <AvatarFallback className="bg-muted text-foreground font-bold text-xs">
                        {(emp.name || 'Staff').split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 flex-wrap">
                        <p className="text-xs font-bold text-foreground truncate">
                          {emp.name}
                        </p>
                        {empStaffType === 'ADMIN_STAFF' && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            <Crown className="h-2.5 w-2.5" /> Admin
                          </span>
                        )}
                        {empStaffType === 'MANAGER_STAFF' && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                            <ShieldCheck className="h-2.5 w-2.5" /> Manager
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                        {emp.role}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1.5 border-t border-border/50 text-[10px]">
                    <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground">
                      {empStaffType === 'ADMIN_STAFF' ? '100% Admin' : empStaffType === 'MANAGER_STAFF' ? '100% Manager' : '55% / 45%'}
                    </span>
                    {hasLoan ? (
                      <span className="font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        Loan: ₹{(emp.credits || 0).toLocaleString('en-IN')}
                      </span>
                    ) : null}
                  </div>

                  <div className="pt-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 flex items-center justify-between">
                    <span>View Settlement</span>
                    <span>→</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Main Management Sections (hidden on mobile, visible on desktop >= 768px) */}
      <div className="hidden md:block space-y-6">
        {/* 3. Daily Expense Entry Dialog (opened from a table row) */}
        <Dialog open={isExpenseDialogOpen} onOpenChange={setIsExpenseDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto bg-card text-card-foreground border border-border/60 p-0 rounded-2xl">
        <DialogHeader className="bg-muted/30 border-b border-border/60 py-3.5 px-4 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                <Receipt className="h-4 w-4 text-amber-500" />
                Log Daily Expense for {selectedStaff ? selectedStaff.name : 'Selected Staff'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Daily expenses logged here are deducted from staff's 45% commission during monthly settlement.
              </DialogDescription>
            </div>
            {expenses.length > 0 && (
              <Badge variant="outline" className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 text-xs py-1 font-semibold">
                Month's Expenses: ₹{monthTotals.totalExpenses.toLocaleString('en-IN')} ({expenses.length} entries)
              </Badge>
            )}
          </div>
        </DialogHeader>
        <div className="p-4 space-y-4">
          <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
            <div>
              <Label className="text-xs text-foreground font-semibold mb-1.5 block">Expense Date</Label>
              <Input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="h-9 text-xs focus-visible:ring-amber-500"
                required
              />
            </div>

            <div>
              <Label className="text-xs text-foreground font-semibold mb-1.5 block">Amount (₹ INR)</Label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-muted-foreground font-bold">₹</span>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="e.g. 250"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  className="h-9 text-xs pl-7 focus-visible:ring-amber-500"
                  required
                />
              </div>
            </div>

            <div>
              <Label className="text-xs text-foreground font-semibold mb-1.5 block">Category</Label>
              <Select value={expenseCategory} onValueChange={setExpenseCategory}>
                <SelectTrigger className="h-9 text-xs focus:ring-amber-500">
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat} className="text-xs">
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs text-foreground font-semibold mb-1.5 block">Reason / Note (Optional)</Label>
              <Input
                type="text"
                placeholder="e.g. Lunch allowance, cab, tools"
                value={expenseNote}
                onChange={(e) => setExpenseNote(e.target.value)}
                className="h-9 text-xs focus-visible:ring-amber-500"
              />
            </div>

            <Button
              type="submit"
              disabled={isSubmittingExpense || !selectedStaff}
              className="h-9 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs"
            >
              <Plus className="h-3.5 w-3.5 mr-1 stroke-[2.5]" />
              {isSubmittingExpense ? 'Saving...' : 'Save Expense'}
            </Button>
          </form>

          {/* Quick Amount Helper Chips */}
          <div className="flex items-center gap-1.5 flex-wrap text-xs pt-1">
            <span className="text-[11px] font-medium text-muted-foreground">Quick amounts:</span>
            {[100, 200, 350, 500, 1000].map(val => (
              <button
                key={val}
                type="button"
                onClick={() => setExpenseAmount(String(val))}
                className="px-2 py-0.5 rounded-md bg-muted hover:bg-muted/80 text-foreground text-[11px] border border-border/60 hover:border-amber-500/50 transition-colors cursor-pointer font-medium"
              >
                +₹{val}
              </button>
            ))}
          </div>

          {/* Collapsible View of Logged Expenses for Selected Month */}
          {expenses.length > 0 && (
            <div className="mt-3 pt-3 border-t border-border/60">
              <details className="group">
                <summary className="cursor-pointer text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-500 flex items-center justify-between list-none">
                  <span className="flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5" />
                    View All {expenses.length} Logged Expenses for {monthName} (Total: ₹{monthTotals.totalExpenses.toLocaleString('en-IN')})
                  </span>
                  <span className="text-[10px] text-muted-foreground group-open:rotate-180 transition-transform">▼</span>
                </summary>

                <div className="mt-3 overflow-x-auto rounded-xl border border-border/60">
                  <table className="w-full text-xs text-left text-foreground">
                    <thead className="bg-muted text-muted-foreground text-[11px] uppercase tracking-wider border-b border-border/60">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3">Note / Reason</th>
                        <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                        <th className="py-2.5 px-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {expenses.map((exp) => (
                        <tr key={exp.id} className="hover:bg-muted/40 transition-colors">
                          <td className="py-2 px-3 font-medium text-foreground whitespace-nowrap">{exp.date}</td>
                          <td className="py-2 px-3">
                            <Badge variant="outline" className="text-[10px] py-0 bg-muted text-muted-foreground border-border/60">
                              {exp.category}
                            </Badge>
                          </td>
                          <td className="py-2 px-3 text-muted-foreground max-w-xs truncate">{exp.note || '-'}</td>
                          <td className="py-2 px-3 text-right font-bold text-rose-600 dark:text-rose-400">
                            ₹{exp.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleOpenEdit(exp)}
                                className="h-6 w-6 text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 hover:bg-muted"
                                title="Edit Expense"
                              >
                                <Edit3 className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteExpense(exp.id, exp.amount)}
                                className="h-6 w-6 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-muted"
                                title="Delete Expense"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          )}
        </div>
      </DialogContent>
      </Dialog>

      {/* 4. Daily Earnings Table */}
      <div
        ref={tallyAnchorRef}
        className="payments-tally-anchor"
        style={{ '--tally-scroll-travel': `${tallyScrollTravel}px` } as React.CSSProperties}
      >
      <div
        className="payments-tally-dock [&>div]:h-full"
      >
      <Card className="payments-tally-card bg-card border-2 border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden md:flex md:h-full md:flex-col">
        <CardHeader className="bg-muted/30 border-b border-border/60 py-4 px-4">
          <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2 leading-snug">
                <Coins className="h-5 w-5 text-amber-500" />
                Daily Earnings & Commission Table — {selectedStaff ? selectedStaff.name : 'Staff'} ({monthName} {selectedYear})
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Daily earnings calculated dynamically from completed & paid bookings for {selectedStaff ? selectedStaff.name : 'this staff'}.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline" className={`text-xs py-1 ${
                staffType === 'ADMIN_STAFF'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 font-semibold'
                  : staffType === 'MANAGER_STAFF'
                    ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40 font-semibold'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-semibold'
              }`}>
                {staffType === 'ADMIN_STAFF'
                  ? 'Admin 100% Retained (Owner Services)'
                  : staffType === 'MANAGER_STAFF'
                    ? 'Manager 100% Payout (0% Admin Cut)'
                    : 'Split: 55% Admin / 45% Staff'}
              </Badge>
              <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 text-xs py-1 font-semibold">
                {monthTotals.totalAppointments} Bookings in {monthName}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="payments-tally-content p-0 md:min-h-0 md:flex-1">
          <div
            ref={tallyScrollerRef}
            className="payments-tally-scroller relative overflow-x-auto scrollbar-thin scrollbar-thumb-border md:h-full md:overflow-y-hidden"
            tabIndex={0}
            role="region"
            aria-label={`Daily earnings table for ${selectedStaff ? selectedStaff.name : 'staff'}, ${monthName} ${selectedYear}`}
            aria-describedby="tally-scroll-instructions"
          >
            <span id="tally-scroll-instructions" className="sr-only">
              The table begins scrolling when it reaches the dashboard header. At the first or last row, scrolling continues on the page.
            </span>
            <table className="w-full min-w-[900px] text-xs text-left border-collapse">
              <thead
                className="sticky top-0 z-20 bg-muted text-muted-foreground font-bold uppercase text-[11px] tracking-wider border-b border-border/60 shadow-xs"
              >
                <tr>
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <span>Date</span>
                      <span className="text-[9px] font-normal text-amber-600 dark:text-amber-400 border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 rounded-full capitalize">
                        click to view apts
                      </span>
                    </div>
                  </th>
                  <th className="py-3 px-4 text-right">Total Earning (₹)</th>
                  <th className="py-3 px-4 text-right bg-amber-500/5 text-amber-700 dark:text-amber-300">
                    {staffType === 'ADMIN_STAFF' ? 'Admin 100% (₹)' : staffType === 'MANAGER_STAFF' ? 'Admin Cut 0% (₹)' : 'Admin 55% (₹)'}
                  </th>
                  <th className="py-3 px-4 text-right bg-emerald-500/5 text-emerald-700 dark:text-emerald-300">
                    {staffType === 'ADMIN_STAFF' ? 'Staff Cut 0% (₹)' : staffType === 'MANAGER_STAFF' ? 'Manager 100% (₹)' : 'Staff 45% (₹)'}
                  </th>
                  <th className="py-3 px-4 text-right bg-rose-500/5 text-rose-700 dark:text-rose-300">Daily Expenses (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-medium text-foreground">
                {dailyRows.map((row) => {
                  const hasEarning = row.totalDailyEarning > 0;
                  const hasExpense = row.totalDailyExpenses > 0;
                  const isExpanded = expandedDate === row.dateStr;
                  const displayApts = showAllBranchForDate && isExpanded
                    ? row.allShopAppointments
                    : row.appointments;

                  return (
                    <React.Fragment key={row.day}>
                      <tr
                        className={`transition-colors ${
                          isExpanded
                            ? 'bg-amber-500/15 dark:bg-amber-500/20 border-l-4 border-amber-500'
                            : row.isToday
                              ? 'bg-amber-500/10 hover:bg-amber-500/15'
                              : 'hover:bg-muted/40'
                        }`}
                      >
                        {/* Staff Name */}
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-6 w-6 border border-border/60">
                              <AvatarImage src={selectedStaff?.photo} />
                              <AvatarFallback className="text-[10px] bg-muted text-foreground">
                                {(selectedStaff?.name || 'Staff').slice(0, 2)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-semibold text-foreground">
                              {selectedStaff?.name || 'Staff'}
                            </span>
                          </div>
                        </td>

                        {/* Date (Clickable to show dropdown) */}
                        <td
                          onClick={() => toggleDateDropdown(row.dateStr)}
                          className="py-2.5 px-4 whitespace-nowrap cursor-pointer select-none group hover:bg-amber-500/15 transition-all"
                          title={`Click to ${isExpanded ? 'close' : 'view'} appointments on ${row.formattedDate}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`font-mono text-xs transition-colors ${
                                isExpanded
                                  ? 'font-bold text-amber-600 dark:text-amber-400 underline decoration-amber-500/60'
                                  : row.isToday
                                    ? 'font-bold text-amber-600 dark:text-amber-400'
                                    : 'text-foreground group-hover:text-amber-600 dark:group-hover:text-amber-400'
                              }`}>
                                {row.formattedDate}
                              </span>
                              {row.isToday && (
                                <Badge className="bg-amber-500 text-slate-950 text-[9px] font-bold py-0 px-1 shrink-0">
                                  Today
                                </Badge>
                              )}
                              {row.appointmentCount > 0 ? (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] py-0 px-1.5 font-semibold transition-colors shrink-0 ${
                                    isExpanded
                                      ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold shadow-xs'
                                      : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 group-hover:bg-amber-500/20 group-hover:text-amber-600 dark:group-hover:text-amber-300'
                                  }`}
                                >
                                  {row.appointmentCount} {row.appointmentCount === 1 ? 'apt' : 'apts'}
                                </Badge>
                              ) : (
                                <span className="text-[10px] text-muted-foreground/60 shrink-0">
                                  0 apts
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pl-1">
                              <ChevronDown
                                className={`h-3.5 w-3.5 text-muted-foreground group-hover:text-amber-500 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180 text-amber-500 font-bold' : ''
                                }`}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Total Earning */}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono font-bold">
                          {hasEarning ? (
                            <span className="text-foreground text-xs">
                              ₹{row.totalDailyEarning.toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">-</span>
                          )}
                        </td>

                        {/* Admin Share */}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono font-bold bg-amber-500/5">
                          {hasEarning ? (
                            <span className="text-amber-600 dark:text-amber-400">
                              ₹{row.adminDailyShare.toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">-</span>
                          )}
                        </td>

                        {/* Staff Share */}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono font-bold bg-emerald-500/5">
                          {hasEarning ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              ₹{row.staffDailyShare.toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">-</span>
                          )}
                        </td>

                        {/* Daily Expenses */}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono bg-rose-500/5">
                          <div className="flex items-center justify-end gap-1.5">
                            {hasExpense ? (
                              <>
                              <span className="font-bold text-rose-600 dark:text-rose-400">
                                ₹{row.totalDailyExpenses.toLocaleString('en-IN')}
                              </span>
                              {row.expensesCount > 1 && (
                                <span className="text-[10px] text-rose-500/80">
                                  ({row.expensesCount})
                                </span>
                              )}
                              </>
                            ) : (
                              <span className="text-muted-foreground/40">-</span>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => openExpenseDialogForDate(row.dateStr)}
                              className="h-7 w-7 shrink-0 rounded-full border-rose-300 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-800 dark:hover:bg-rose-950"
                              aria-label={`Add expense for ${row.formattedDate}`}
                              title={`Add expense for ${row.formattedDate}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {/* Dropdown Appointments Drawer */}
                      {isExpanded && (
                        <tr className="bg-amber-500/5 dark:bg-amber-950/20 border-y-2 border-amber-500/30 transition-all">
                          <td colSpan={6} className="p-3 sm:p-5">
                            <div className="rounded-xl border border-amber-500/30 bg-card/95 backdrop-blur-sm p-4 shadow-lg space-y-3">
                              {/* Dropdown Header */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="h-8 w-8 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center font-bold">
                                    <CalendarIcon className="h-4 w-4" />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="text-xs sm:text-sm font-bold text-foreground">
                                        Appointments on {row.formattedDate}
                                      </h4>
                                      <Badge className="text-[10px] bg-amber-500 text-slate-950 font-bold py-0 px-2">
                                        {displayApts.length} {displayApts.length === 1 ? 'Appointment' : 'Appointments'}
                                      </Badge>
                                      {row.totalDailyEarning > 0 && (
                                        <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-mono font-bold py-0">
                                          Daily Earning: ₹{row.totalDailyEarning.toLocaleString('en-IN')}
                                        </Badge>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                      Stylist / Staff: <span className="font-semibold text-foreground">{selectedStaff?.name}</span>
                                      {row.allShopAppointments.length > row.appointments.length && (
                                        <span className="ml-1.5 text-muted-foreground/80">
                                          ({row.allShopAppointments.length} total across branch)
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {row.allShopAppointments.length > row.appointments.length && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setShowAllBranchForDate(!showAllBranchForDate)}
                                      className="h-7 text-[11px] px-2.5 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                                    >
                                      {showAllBranchForDate
                                        ? `Show ${selectedStaff?.name}'s Only (${row.appointments.length})`
                                        : `Show All Branch (${row.allShopAppointments.length})`}
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => toggleDateDropdown(row.dateStr)}
                                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5 mr-1" /> Close
                                  </Button>
                                </div>
                              </div>

                              {/* Appointments List / Table */}
                              {displayApts.length === 0 ? (
                                <div className="py-8 text-center text-muted-foreground space-y-2">
                                  <AlertCircle className="h-7 w-7 mx-auto text-amber-500/40" />
                                  <p className="text-xs font-semibold text-foreground">
                                    No appointments scheduled or recorded on {row.formattedDate}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                                    No bookings were completed or assigned to {selectedStaff?.name} for this date.
                                  </p>
                                </div>
                              ) : (
                                <div className="overflow-x-auto rounded-lg border border-border/70 bg-background/50">
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-muted/80 text-muted-foreground uppercase text-[10px] tracking-wider border-b border-border/70">
                                      <tr>
                                        <th className="py-2.5 px-3 font-bold">Apt No</th>
                                        <th className="py-2.5 px-3 font-bold">Customer</th>
                                        <th className="py-2.5 px-3 font-bold">Services</th>
                                        <th className="py-2.5 px-3 font-bold">Time</th>
                                        <th className="py-2.5 px-3 font-bold text-right">Cost (₹)</th>
                                        <th className="py-2.5 px-3 font-bold text-center">Status</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/40 font-medium">
                                      {displayApts.map((apt) => {
                                        const customer = customers.find(c => c.id === apt.customerId);
                                        const customerName = customer?.name || apt.customerName || apt.customer || 'Walk-in Customer';
                                        const customerPhone = customer?.phone || apt.phone || '';

                                        const serviceNames = (apt.serviceIds || []).map(sid => {
                                          const s = services.find(srv => srv.id === sid);
                                          return s ? s.name : sid;
                                        });
                                        const servicesDisplay = serviceNames.length > 0
                                          ? serviceNames.join(', ')
                                          : (apt.serviceName || apt.service || 'Salon Service');

                                        const cost = Number(apt.paidAmount || 0);

                                        const aptNo = formatShortAppointmentNumber(apt.id);

                                        return (
                                          <tr key={apt.id} className="hover:bg-amber-500/5 transition-colors">
                                            {/* Apt No */}
                                            <td className="py-2.5 px-3 font-mono font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                              {aptNo}
                                            </td>

                                            {/* Customer */}
                                            <td className="py-2.5 px-3">
                                              <div className="flex flex-col">
                                                <span className="font-semibold text-foreground flex items-center gap-1.5">
                                                  <User className="h-3 w-3 text-muted-foreground" />
                                                  {customerName}
                                                </span>
                                                {customerPhone && (
                                                  <span className="text-[10px] text-muted-foreground font-mono ml-4.5">
                                                    {customerPhone}
                                                  </span>
                                                )}
                                              </div>
                                            </td>

                                            {/* Services */}
                                            <td className="py-2.5 px-3">
                                              <div className="flex flex-wrap gap-1 max-w-sm">
                                                {serviceNames.length > 0 ? (
                                                  serviceNames.map((s, idx) => (
                                                    <span
                                                      key={idx}
                                                      className="inline-block px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[10px] font-medium"
                                                    >
                                                      {s}
                                                    </span>
                                                  ))
                                                ) : (
                                                  <span className="text-muted-foreground">{servicesDisplay}</span>
                                                )}
                                              </div>
                                            </td>

                                            {/* Time */}
                                            <td className="py-2.5 px-3 whitespace-nowrap font-mono text-foreground">
                                              <div className="flex items-center gap-1.5">
                                                <Clock className="h-3.5 w-3.5 text-amber-500" />
                                                <span>{apt.time || '-'}</span>
                                              </div>
                                            </td>

                                            {/* Cost */}
                                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                              ₹{cost.toLocaleString('en-IN')}
                                            </td>

                                            {/* Status */}
                                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                              <Badge
                                                variant="outline"
                                                className={`text-[10px] py-0 font-semibold ${
                                                  apt.status === 'completed'
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                    : apt.status === 'scheduled'
                                                      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                                                      : 'bg-muted text-muted-foreground'
                                                }`}
                                              >
                                                {apt.status === 'completed' ? 'Completed' : apt.status === 'scheduled' ? 'Scheduled' : apt.status}
                                              </Badge>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    {displayApts.length > 1 && (
                                      <tfoot className="bg-muted/50 border-t border-border/70 text-[11px] font-bold">
                                        <tr>
                                          <td colSpan={4} className="py-2 px-3 text-right text-muted-foreground">
                                            Day's Total ({displayApts.length} bookings):
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                                            ₹{displayApts.reduce((sum, a) => sum + (Number(a.paidAmount || 0)), 0).toLocaleString('en-IN')}
                                          </td>
                                          <td></td>
                                        </tr>
                                      </tfoot>
                                    )}
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>

              {/* Prominent MONTH TOTAL summary row */}
              <tfoot className="sticky bottom-0 z-20 bg-card border-t-2 border-amber-500 shadow-md text-xs font-black">
                <tr>
                  <td className="py-3 px-4 font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    MONTH TOTAL
                  </td>
                  <td className="py-3 px-4 text-muted-foreground font-mono">
                    {daysInMonth} Days ({monthName} {selectedYear})
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-extrabold text-foreground">
                    ₹{monthTotals.totalEarnings.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-extrabold text-amber-600 dark:text-amber-400 bg-amber-500/10">
                    ₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
                    ₹{monthTotals.totalStaffShare.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-extrabold text-rose-600 dark:text-rose-400 bg-rose-500/10">
                    ₹{monthTotals.totalExpenses.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>
      </div>
      </div>
      </div>
      </div>

      {/* 5. Monthly Settlement Calculation & Final Admin Commission */}
      <div className="hidden md:block">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Card A: Monthly Settlement Summary (Staff Payout) */}
        <Card className="bg-card border-2 border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/60 pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-amber-500" />
                Monthly Settlement Summary — {selectedStaff?.name}
              </CardTitle>
              <Badge variant="outline" className={`text-xs font-semibold ${
                staffType === 'ADMIN_STAFF'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                  : staffType === 'MANAGER_STAFF'
                    ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
              }`}>
                {staffType === 'ADMIN_STAFF' ? 'Admin Staff (100%)' : staffType === 'MANAGER_STAFF' ? 'Manager Staff (100%)' : 'Regular Staff (55/45)'}
              </Badge>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              {staffType === 'ADMIN_STAFF'
                ? 'Owner services earnings retained directly by the Admin, deducting personal expenses and advances.'
                : staffType === 'MANAGER_STAFF'
                  ? 'Branch Manager retains 100% of service earnings with 0% Admin commission deduction.'
                  : 'Standard 45% staff commission payout minus daily expenses and loan balance recovery.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                <span>Total Eligible Bookings (100%):</span>
                <span className="font-mono font-bold text-foreground">
                  ₹{monthTotals.totalEarnings.toLocaleString('en-IN')}
                </span>
              </div>

              {staffType === 'ADMIN_STAFF' && (
                <>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">Admin Retained Share (100%):</span>
                    <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400 text-sm">
                      + ₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span>Staff Cut (0%):</span>
                    <span className="font-mono font-medium text-muted-foreground/60">
                      ₹0 (Owner Services)
                    </span>
                  </div>
                </>
              )}

              {staffType === 'MANAGER_STAFF' && (
                <>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span>Admin Cut (0%):</span>
                    <span className="font-mono font-medium text-muted-foreground/60">
                      ₹0 (0% Admin Deduction)
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span className="text-indigo-600 dark:text-indigo-300 font-semibold">Manager Gross Earnings (100%):</span>
                    <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">
                      + ₹{staffGrossCommission.toLocaleString('en-IN')}
                    </span>
                  </div>
                </>
              )}

              {staffType === 'REGULAR_STAFF' && (
                <>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span>Admin Share (55%):</span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                      ₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                    <span className="text-foreground font-semibold">Staff Gross Commission (45%):</span>
                    <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 text-sm">
                      + ₹{staffGrossCommission.toLocaleString('en-IN')}
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                <span className="text-rose-600 dark:text-rose-400">Deductible Expenses:</span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  - ₹{monthTotals.totalExpenses.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <span className="text-amber-600 dark:text-amber-400 font-medium">Owner Credits / Loan Advance:</span>
                  <button
                    type="button"
                    onClick={() => selectedStaff && setCreditModalStaff(selectedStaff)}
                    className="text-[10px] text-amber-600 dark:text-amber-400 hover:underline font-medium cursor-pointer"
                  >
                    (View Loan Ledger)
                  </button>
                </div>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  ₹{staffOutstandingCredits.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-border/40 text-muted-foreground">
                <span className="text-amber-600/90 dark:text-amber-300/90 font-medium">Applicable Loan Deduction (this month):</span>
                <span className="font-mono font-bold text-amber-600/90 dark:text-amber-300/90">
                  - ₹{applicableLoanDeduction.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Final Payment / Revenue Box */}
            <div className={`p-4 rounded-xl border shadow-xs ${
              staffType === 'ADMIN_STAFF'
                ? 'bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-card border-amber-500/40'
                : staffType === 'MANAGER_STAFF'
                  ? 'bg-gradient-to-br from-indigo-500/10 via-indigo-500/5 to-card border-indigo-500/40'
                  : 'bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-card border-emerald-500/40'
            }`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${
                    staffType === 'ADMIN_STAFF' ? 'text-amber-700 dark:text-amber-400' : staffType === 'MANAGER_STAFF' ? 'text-indigo-700 dark:text-indigo-400' : 'text-emerald-700 dark:text-emerald-400'
                  }`}>
                    {staffType === 'ADMIN_STAFF'
                      ? `Net Admin Retained Revenue`
                      : staffType === 'MANAGER_STAFF'
                        ? `Final Manager Payment (Payable to ${selectedStaff?.name})`
                        : `Final Staff Payment (Payable to ${selectedStaff?.name})`}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {staffType === 'ADMIN_STAFF'
                      ? '100% Eligible Revenue - Deductible Expenses - Loan Recovery'
                      : staffType === 'MANAGER_STAFF'
                        ? '100% Manager Earnings - Total Expenses - Applicable Loan'
                        : 'Gross Commission (45%) - Total Expenses - Applicable Loan'}
                  </p>
                </div>
                <p className={`font-mono text-2xl font-black ${
                  staffType === 'ADMIN_STAFF' ? 'text-amber-600 dark:text-amber-400' : staffType === 'MANAGER_STAFF' ? 'text-indigo-600 dark:text-indigo-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}>
                  ₹{(staffType === 'ADMIN_STAFF' ? finalAdminCommission : finalStaffPayment).toLocaleString('en-IN')}
                </p>
              </div>

              {remainingLoanBalance > 0 && (
                <div className="mt-2.5 pt-2 border-t border-amber-500/20 flex items-center justify-between text-[11px]">
                  <span className="text-amber-600 dark:text-amber-400 font-medium">Unrecovered Loan Carryover:</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    ₹{remainingLoanBalance.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>

            <Button
              type="button"
              onClick={openSettlementModal}
              className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs"
            >
              <CheckCircle2 className="h-4 w-4 mr-1.5 stroke-[2.5]" />
              Settle Month & Record Payout
            </Button>
          </CardContent>
        </Card>

        {/* Card B: Dedicated Final Admin Commission Display */}
        <Card className="bg-card border-2 border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <CardHeader className="bg-amber-500/5 border-b border-amber-500/20 pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold text-amber-600 dark:text-amber-400 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-500 fill-amber-500/20" />
                {staffType === 'ADMIN_STAFF'
                  ? 'Salon Owner Net Yield (Admin Services)'
                  : staffType === 'MANAGER_STAFF'
                    ? 'Salon Owner Yield (Manager Services)'
                    : 'Final Admin Commission (Salon Owner Retained)'}
              </CardTitle>
              <Badge className="bg-amber-500 text-slate-950 font-bold text-xs">
                {staffType === 'ADMIN_STAFF' ? '100% Retained' : staffType === 'MANAGER_STAFF' ? '0% Cut + Recovery' : '55% + Deductions'}
              </Badge>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              {staffType === 'ADMIN_STAFF'
                ? 'Total revenue retained by the salon owner from personally performed appointments.'
                : staffType === 'MANAGER_STAFF'
                  ? '0% Admin commission cut taken from Manager services; recovered expenses & loans are retained.'
                  : 'Total financial yield retained by the salon owner after staff commissions and expense reconciliations.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-muted/60 border border-border/60 space-y-2 text-xs">
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                Admin Yield Formula ({staffType === 'ADMIN_STAFF' ? 'Admin Staff' : staffType === 'MANAGER_STAFF' ? 'Manager Staff' : 'Regular Staff'}):
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-mono font-semibold bg-background p-2 rounded-lg border border-amber-500/20">
                {staffType === 'ADMIN_STAFF'
                  ? '100% Admin Earnings - Personal Expenses - Loan Repayment = Net Admin Retained'
                  : staffType === 'MANAGER_STAFF'
                    ? '0% Admin Cut on Manager Services + Recovered Expenses + Recovered Loans = Final Admin Yield'
                    : '55% Admin Share + Total Staff Expenses + Staff Credits (recovered) = Final Admin Commission'}
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Percent className="h-3.5 w-3.5 text-amber-500" />
                  {staffType === 'ADMIN_STAFF' ? 'Admin 100% Share from Bookings:' : staffType === 'MANAGER_STAFF' ? 'Admin Cut from Manager Services (0%):' : 'Admin 55% Share from Bookings:'}
                </span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  + ₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Receipt className="h-3.5 w-3.5 text-rose-500" />
                  Staff Expenses Reimbursed/Deducted:
                </span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  {staffType === 'ADMIN_STAFF' ? '-' : '+'} ₹{monthTotals.totalExpenses.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Coins className="h-3.5 w-3.5 text-amber-500" />
                  Staff Credits / Loan Recovered:
                </span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {staffType === 'ADMIN_STAFF' ? '-' : '+'} ₹{applicableLoanDeduction.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Dedicated Grand Final Admin Commission Display */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-amber-500/15 via-amber-500/5 to-card border-2 border-amber-500/50 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Banknote className="h-4 w-4" /> {staffType === 'ADMIN_STAFF' ? 'Net Admin Retained Revenue' : 'Final Admin Commission'}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Net owner revenue for {monthName} {selectedYear}
                  </p>
                </div>
                <p className="font-mono text-3xl font-black text-amber-600 dark:text-amber-400">
                  ₹{finalAdminCommission.toLocaleString('en-IN')}
                </p>
              </div>

              <div className="mt-3 pt-2.5 border-t border-amber-500/20 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Revenue Reconciliation:</span>
                <span className="font-mono text-foreground font-bold">
                  {staffType === 'ADMIN_STAFF'
                    ? `100% Owner Revenue Retained = ₹${finalAdminCommission.toLocaleString('en-IN')}`
                    : `₹${finalStaffPayment.toLocaleString('en-IN')} (Staff) + ₹${finalAdminCommission.toLocaleString('en-IN')} (Admin) = ₹${(finalStaffPayment + finalAdminCommission).toLocaleString('en-IN')}`}
                </span>
              </div>
            </div>

            {/* Financial Overview Explanatory Note */}
            <div className="flex items-start gap-2 p-3 rounded-xl bg-muted/40 border border-border/60 text-[11px] text-muted-foreground">
              <Info className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <p>
                {staffType === 'ADMIN_STAFF'
                  ? 'As salon owner performing direct appointments, 100% of eligible revenue is retained by the Admin, deducting personal expenses and advance repayments.'
                  : staffType === 'MANAGER_STAFF'
                    ? 'Branch Managers earn 100% of the revenue from their own salon services with zero Admin commission deduction. Reimbursed expenses and loan advances are settled to the Admin.'
                    : 'The salon owner earns the 55% base commission on eligible salon services, retains expense deductions incurred on behalf of staff, and recovers outstanding loan advances.'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
      </div>

      {/* Mobile Staff Detail Popup Dialog (Smartphone < 768px) */}
      <Dialog open={isMobileDetailOpen} onOpenChange={setIsMobileDetailOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-3.5 sm:p-6 rounded-2xl">
          {!selectedStaff ? (
            <div className="p-6 text-center text-muted-foreground text-xs">
              No staff member selected.
            </div>
          ) : (
            <>
              <DialogHeader className="border-b border-border/60 pb-3">
                <div className="flex items-center gap-3">
                  <Avatar className="h-11 w-11 border-2 border-amber-500/40 shrink-0">
                    <AvatarImage src={selectedStaff.photo} alt={selectedStaff.name} />
                    <AvatarFallback className="bg-muted text-foreground font-bold text-xs">
                      {(selectedStaff.name || 'Staff').split(' ').map(n => n[0]).join('')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <DialogTitle className="text-base font-bold text-foreground">
                        {selectedStaff.name}
                      </DialogTitle>
                      <Badge variant="outline" className={cn(
                        "text-[10px] py-0 px-2 font-bold",
                        staffType === 'ADMIN_STAFF' && "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
                        staffType === 'MANAGER_STAFF' && "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40",
                        staffType === 'REGULAR_STAFF' && "bg-muted text-muted-foreground"
                      )}>
                        {staffType === 'ADMIN_STAFF' ? 'Admin Staff' : staffType === 'MANAGER_STAFF' ? 'Manager Staff' : 'Regular Staff'}
                      </Badge>
                    </div>
                    <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                      {selectedStaff.role} • {monthName} {selectedYear}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4 pt-2">
                {/* 1. Monthly Settlement Summary */}
                <div className="rounded-xl border border-border/70 p-3.5 space-y-3 bg-muted/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-amber-500" />
                      Monthly Settlement Summary
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {monthName} {selectedYear}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                      <span>Eligible Bookings (100%):</span>
                      <span className="font-mono font-bold text-foreground">₹{monthTotals.totalEarnings.toLocaleString('en-IN')}</span>
                    </div>

                    {staffType === 'ADMIN_STAFF' && (
                      <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">Admin Retained (100%):</span>
                        <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400">+ ₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}</span>
                      </div>
                    )}

                    {staffType === 'MANAGER_STAFF' && (
                      <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Manager Gross (100%):</span>
                        <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400">+ ₹{staffGrossCommission.toLocaleString('en-IN')}</span>
                      </div>
                    )}

                    {staffType === 'REGULAR_STAFF' && (
                      <>
                        <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                          <span>Admin Share (55%):</span>
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-400">₹{monthTotals.totalAdminShare.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                          <span className="text-foreground font-semibold">Staff Commission (45%):</span>
                          <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">+ ₹{staffGrossCommission.toLocaleString('en-IN')}</span>
                        </div>
                      </>
                    )}

                    <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                      <span className="text-rose-600 dark:text-rose-400">Deductible Expenses:</span>
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400">- ₹{monthTotals.totalExpenses.toLocaleString('en-IN')}</span>
                    </div>

                    {staffOutstandingCredits > 0 && (
                      <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <span className="text-amber-600 dark:text-amber-400">Staff Loan Advance:</span>
                          <button
                            type="button"
                            onClick={() => selectedStaff && setCreditModalStaff(selectedStaff)}
                            className="text-[10px] text-amber-600 hover:underline"
                          >
                            (Ledger)
                          </button>
                        </div>
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-400">₹{staffOutstandingCredits.toLocaleString('en-IN')}</span>
                      </div>
                    )}

                    {applicableLoanDeduction > 0 && (
                      <div className="flex justify-between py-1 border-b border-border/40 text-muted-foreground">
                        <span className="text-amber-600">Loan Deduction (this month):</span>
                        <span className="font-mono font-bold text-amber-600">- ₹{applicableLoanDeduction.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                  </div>

                  {/* Net Payable / Net Yield Box */}
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">
                        {staffType === 'ADMIN_STAFF' ? 'Net Admin Retained' : 'Final Staff Payment'}
                      </span>
                      <span className="text-[9px] text-muted-foreground">After expenses & loan recovery</span>
                    </div>
                    <span className="font-mono text-xl font-black text-emerald-600 dark:text-emerald-400">
                      ₹{(staffType === 'ADMIN_STAFF' ? finalAdminCommission : finalStaffPayment).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Settle Month Button */}
                  <Button
                    type="button"
                    onClick={openSettlementModal}
                    className="w-full h-9 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                    Settle Month & Record Payout
                  </Button>
                </div>

                {/* 2. Daily Earnings Breakdown (Full Information Compact Cards for Mobile) */}
                <div className="rounded-xl border border-border/70 p-3 sm:p-3.5 space-y-3 bg-muted/20">
                  <div className="flex flex-col min-[360px]:flex-row min-[360px]:items-center justify-between gap-1.5 pb-0.5 border-b border-border/40">
                    <div>
                      <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <Coins className="h-4 w-4 text-amber-500" />
                        Daily Earnings & Breakdown
                      </span>
                      <span className="text-[10px] text-muted-foreground block mt-0.5">
                        {monthTotals.totalAppointments} Bookings • Tap card to toggle appointments
                      </span>
                    </div>

                    {/* Filter active days vs all days */}
                    <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-lg border border-border/60 self-start min-[360px]:self-auto">
                      <button
                        type="button"
                        onClick={() => setMobileEarningsFilter('active')}
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded font-bold transition-all cursor-pointer",
                          mobileEarningsFilter === 'active'
                            ? "bg-amber-500 text-slate-950 shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Active ({dailyRows.filter(r => r.totalDailyEarning > 0 || r.totalDailyExpenses > 0 || r.appointmentCount > 0).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileEarningsFilter('all')}
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded font-bold transition-all cursor-pointer",
                          mobileEarningsFilter === 'all'
                            ? "bg-amber-500 text-slate-950 shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        All ({dailyRows.length})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5">
                    {displayedMobileRows.length === 0 ? (
                      <div className="text-center py-6 text-muted-foreground space-y-1.5">
                        <p className="text-xs font-semibold text-foreground">No earnings or bookings recorded for this month.</p>
                        <p className="text-[10px]">
                          Switch to{' '}
                          <button
                            type="button"
                            onClick={() => setMobileEarningsFilter('all')}
                            className="text-amber-600 dark:text-amber-400 font-bold underline"
                          >
                            All Days ({dailyRows.length})
                          </button>{' '}
                          to view full calendar dates.
                        </p>
                      </div>
                    ) : (
                      displayedMobileRows.map((row) => {
                        const isExpanded = expandedDate === row.dateStr;
                        const hasEarning = row.totalDailyEarning > 0;
                        const hasExpense = row.totalDailyExpenses > 0;

                        return (
                          <div
                            key={`modal-row-${row.dateStr}`}
                            className={cn(
                              "rounded-xl border transition-all text-xs overflow-hidden shadow-2xs",
                              isExpanded
                                ? "border-amber-500 bg-card ring-1 ring-amber-500/30"
                                : row.isToday
                                  ? "border-amber-500/50 bg-amber-500/[0.04]"
                                  : "border-border/70 bg-card hover:border-amber-500/40"
                            )}
                          >
                            {/* Card Header: Clickable to toggle appointments */}
                            <div
                              onClick={() => toggleDateDropdown(row.dateStr)}
                              className="p-2.5 sm:p-3 cursor-pointer select-none flex items-center justify-between gap-2 bg-muted/30 hover:bg-muted/50 transition-colors"
                              title={`Click to ${isExpanded ? 'collapse' : 'view'} appointments on ${row.formattedDate}`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <span className="font-bold text-foreground text-xs sm:text-sm">
                                  {row.formattedDate}
                                </span>
                                {row.isToday && (
                                  <Badge className="bg-amber-500 text-slate-950 font-extrabold text-[9px] py-0 px-1.5 h-4">
                                    Today
                                  </Badge>
                                )}
                                {row.appointmentCount > 0 ? (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[10px] py-0 px-1.5 font-bold shrink-0",
                                      isExpanded
                                        ? "bg-amber-500 text-slate-950 border-amber-500"
                                        : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30"
                                    )}
                                  >
                                    {row.appointmentCount} {row.appointmentCount === 1 ? 'apt' : 'apts'}
                                  </Badge>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground/60 shrink-0 font-medium">
                                    0 apts
                                  </span>
                                )}
                              </div>

                              {/* Dropdown Indicator Pill & Chevron */}
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold hidden min-[360px]:inline">
                                  {isExpanded ? 'Hide Apts' : 'View Apts'}
                                </span>
                                <div
                                  className={cn(
                                    "h-6 w-6 rounded-full flex items-center justify-center transition-transform duration-200",
                                    isExpanded
                                      ? "bg-amber-500 text-slate-950 rotate-180"
                                      : "bg-muted text-muted-foreground"
                                  )}
                                >
                                  <ChevronDown className="h-3.5 w-3.5" />
                                </div>
                              </div>
                            </div>

                            {/* 4-Box Financial Metrics Grid (Total Earning, Admin Share, Staff Share, Expenses) */}
                            <div className="p-2.5 sm:p-3 pt-2 grid grid-cols-2 min-[400px]:grid-cols-4 gap-1.5 border-t border-border/40 bg-card/60">
                              {/* 1. Total Earning */}
                              <div className="bg-muted/40 rounded-lg p-2 flex flex-col justify-between border border-border/40">
                                <span className="text-[9px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                                  Total Earning
                                </span>
                                <span className="font-mono font-bold text-xs sm:text-sm text-foreground mt-0.5">
                                  {hasEarning ? `₹${row.totalDailyEarning.toLocaleString('en-IN')}` : '-'}
                                </span>
                              </div>

                              {/* 2. Admin Share */}
                              <div className="bg-amber-500/10 border border-amber-500/25 rounded-lg p-2 flex flex-col justify-between">
                                <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider truncate">
                                  {staffType === 'ADMIN_STAFF' ? 'Admin 100%' : staffType === 'MANAGER_STAFF' ? 'Admin 0%' : 'Admin 55%'}
                                </span>
                                <span className="font-mono font-bold text-xs sm:text-sm text-amber-600 dark:text-amber-400 mt-0.5">
                                  {row.adminDailyShare > 0 ? `₹${row.adminDailyShare.toLocaleString('en-IN')}` : '-'}
                                </span>
                              </div>

                              {/* 3. Staff Share */}
                              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-2 flex flex-col justify-between">
                                <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider truncate">
                                  {staffType === 'ADMIN_STAFF' ? 'Staff Cut 0%' : staffType === 'MANAGER_STAFF' ? 'Manager 100%' : 'Staff 45%'}
                                </span>
                                <span className="font-mono font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 mt-0.5">
                                  {row.staffDailyShare > 0 ? `₹${row.staffDailyShare.toLocaleString('en-IN')}` : '-'}
                                </span>
                              </div>

                              {/* 4. Daily Expenses */}
                              <div className="bg-rose-500/10 border border-rose-500/25 rounded-lg p-2 flex flex-col justify-between">
                                <span className="text-[9px] font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider truncate">
                                  Expenses
                                </span>
                                <span className="font-mono font-bold text-xs sm:text-sm text-rose-600 dark:text-rose-400 mt-0.5">
                                  {hasExpense ? `-₹${row.totalDailyExpenses.toLocaleString('en-IN')}` : '-'}
                                </span>
                              </div>
                            </div>

                            {/* Expanded Appointments Dropdown Drawer */}
                            {isExpanded && (
                              <div className="border-t-2 border-amber-500/40 bg-amber-500/[0.03] p-2.5 sm:p-3 space-y-2">
                                <div className="flex items-center justify-between text-xs pb-1.5 border-b border-border/50">
                                  <div className="flex items-center gap-1.5 font-bold text-foreground text-xs">
                                    <CalendarIcon className="h-3.5 w-3.5 text-amber-500" />
                                    <span>Appointments ({row.appointments.length})</span>
                                  </div>
                                  {hasEarning && (
                                    <Badge variant="outline" className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-mono font-bold">
                                      Day Total: ₹{row.totalDailyEarning.toLocaleString('en-IN')}
                                    </Badge>
                                  )}
                                </div>

                                {row.appointments.length === 0 ? (
                                  <div className="text-center py-4 text-muted-foreground text-xs bg-muted/20 rounded-lg border border-dashed border-border/60">
                                    <AlertCircle className="h-4 w-4 mx-auto text-amber-500/60 mb-1" />
                                    <p className="font-medium text-[11px]">No bookings recorded for {selectedStaff.name} on this date.</p>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                                    {row.appointments.map((apt) => {
                                      const cust = customers.find(c => c.id === apt.customerId);
                                      const custName = cust?.name || apt.customerName || apt.customer || 'Walk-in Customer';
                                      const custPhone = cust?.phone || apt.phone || '';

                                      const serviceNames = (apt.serviceIds || []).map(sid => {
                                        const s = services.find(srv => srv.id === sid);
                                        return s ? s.name : sid;
                                      });
                                      const servicesDisplay = serviceNames.length > 0
                                        ? serviceNames.join(', ')
                                        : 'Salon Service';

                                      const cost = Number(apt.paidAmount || 0);

                                      const aptNo = formatShortAppointmentNumber(apt.id);

                                      return (
                                        <div
                                          key={apt.id}
                                          className="rounded-lg border border-border/70 bg-card p-2.5 text-xs space-y-1 shadow-2xs"
                                        >
                                          {/* Time, Apt ID & Status */}
                                          <div className="flex items-center justify-between gap-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-mono font-bold text-foreground text-[10px] sm:text-[11px] bg-muted px-1.5 py-0.5 rounded flex items-center gap-1">
                                                <Clock className="h-3 w-3 text-amber-500" />
                                                {apt.time || 'Time N/A'}
                                              </span>
                                              <span className="text-[10px] text-muted-foreground font-mono">
                                                {aptNo}
                                              </span>
                                            </div>
                                            <Badge
                                              className={cn(
                                                "text-[9px] py-0 px-1.5 capitalize font-semibold",
                                                apt.status === 'completed' && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
                                                apt.status === 'scheduled' && "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
                                                apt.status === 'cancelled' && "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30"
                                              )}
                                              variant="outline"
                                            >
                                              {apt.status}
                                            </Badge>
                                          </div>

                                          {/* Customer & Price */}
                                          <div className="flex items-center justify-between gap-2 pt-0.5">
                                            <span className="font-bold text-foreground text-xs flex items-center gap-1 truncate">
                                              <User className="h-3 w-3 text-muted-foreground shrink-0" />
                                              {custName}
                                            </span>
                                            <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-xs shrink-0">
                                              ₹{cost.toLocaleString('en-IN')}
                                            </span>
                                          </div>

                                          {/* Services List */}
                                          <p className="text-[10px] text-muted-foreground line-clamp-2">
                                            {servicesDisplay}
                                          </p>

                                          {/* Direct Phone Link */}
                                          {custPhone && (
                                            <div className="text-[10px] text-muted-foreground pt-1 border-t border-border/40 flex justify-between items-center">
                                              <span>Phone: {custPhone}</span>
                                              <a
                                                href={`tel:${custPhone}`}
                                                className="text-amber-600 dark:text-amber-400 hover:underline font-bold flex items-center gap-1"
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <Phone className="h-2.5 w-2.5" /> Call
                                              </a>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Day's Logged Expenses Mini-Feed (if any on this date) */}
                                {row.dayExpenses.length > 0 && (
                                  <div className="pt-2 border-t border-border/50 space-y-1">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                      <span className="flex items-center gap-1">
                                        <Receipt className="h-3 w-3" /> Day's Logged Expenses
                                      </span>
                                      <span className="font-mono">
                                        -₹{row.totalDailyExpenses.toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                    <div className="space-y-1">
                                      {row.dayExpenses.map((de) => (
                                        <div
                                          key={`day-exp-${de.id}`}
                                          className="text-[10px] bg-rose-500/10 border border-rose-500/20 px-2 py-1 rounded flex justify-between items-center text-foreground"
                                        >
                                          <span className="truncate">{de.category} {de.note ? `• ${de.note}` : ''}</span>
                                          <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0 ml-1">
                                            ₹{de.amount.toLocaleString('en-IN')}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 3. Logged Expenses for Month */}
                <div className="rounded-xl border border-border/70 p-3.5 space-y-2.5 bg-muted/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Receipt className="h-4 w-4 text-rose-500" />
                      Logged Expenses ({expenses.length} entries)
                    </span>
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                      Total: ₹{monthTotals.totalExpenses.toLocaleString('en-IN')}
                    </span>
                  </div>

                  {expenses.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2 text-center">No expenses logged for this month.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {expenses.map((exp) => (
                        <div key={`modal-exp-${exp.id}`} className="rounded-lg border border-border/60 bg-card p-2 text-xs flex items-center justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-foreground">{exp.date}</span>
                              <Badge variant="outline" className="text-[9px] py-0 px-1 bg-muted">
                                {exp.category}
                              </Badge>
                            </div>
                            {exp.note && <p className="text-[10px] text-muted-foreground truncate">{exp.note}</p>}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-xs">
                              ₹{exp.amount.toLocaleString('en-IN')}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenEdit(exp)}
                              className="h-6 w-6 text-muted-foreground hover:text-amber-600"
                            >
                              <Edit3 className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteExpense(exp.id, exp.amount)}
                              className="h-6 w-6 text-muted-foreground hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Log Daily Expense Form (At bottom of popup) */}
                <div className="rounded-xl border-2 border-amber-500/30 p-3.5 space-y-3 bg-amber-500/[0.02]">
                  <div>
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Plus className="h-4 w-4 text-amber-500" />
                      Log Daily Expense for {selectedStaff.name}
                    </span>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Deducted from staff commission during settlement
                    </p>
                  </div>

                  <form onSubmit={handleAddExpense} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[10px] font-semibold text-foreground mb-1 block">Expense Date</Label>
                        <Input
                          type="date"
                          value={expenseDate}
                          onChange={(e) => setExpenseDate(e.target.value)}
                          className="h-8 text-xs"
                          required
                        />
                      </div>

                      <div>
                        <Label className="text-[10px] font-semibold text-foreground mb-1 block">Amount (₹)</Label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-xs text-muted-foreground font-bold">₹</span>
                          <Input
                            type="number"
                            step="0.01"
                            min="1"
                            placeholder="0.00"
                            value={expenseAmount}
                            onChange={(e) => setExpenseAmount(e.target.value)}
                            className="h-8 text-xs pl-6 font-mono"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[10px] font-semibold text-foreground mb-1 block">Category</Label>
                        <Select value={expenseCategory} onValueChange={setExpenseCategory}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Category" />
                          </SelectTrigger>
                          <SelectContent>
                            {EXPENSE_CATEGORIES.map(cat => (
                              <SelectItem key={cat} value={cat} className="text-xs">
                                {cat}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label className="text-[10px] font-semibold text-foreground mb-1 block">Note / Reason</Label>
                        <Input
                          type="text"
                          placeholder="e.g. Lunch, cab"
                          value={expenseNote}
                          onChange={(e) => setExpenseNote(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>

                    {/* Quick Amount Helper Chips */}
                    <div className="flex items-center gap-1 flex-wrap text-xs pt-0.5">
                      <span className="text-[10px] text-muted-foreground">Quick:</span>
                      {[100, 200, 350, 500, 1000].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setExpenseAmount(String(val))}
                          className="px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground text-[10px] border border-border/60 cursor-pointer"
                        >
                          +₹{val}
                        </button>
                      ))}
                    </div>

                    <Button
                      type="submit"
                      disabled={isSubmittingExpense || !expenseAmount || Number(expenseAmount) <= 0}
                      className="w-full h-8 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      {isSubmittingExpense ? 'Logging...' : 'Log Expense'}
                    </Button>
                  </form>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Expense Dialog */}
      <Dialog open={editingExpense !== null} onOpenChange={(open) => !open && setEditingExpense(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto bg-card text-card-foreground border border-border/60 p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Edit3 className="h-4 w-4 text-amber-500" />
              Edit Staff Expense
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Modify the expense details for {editingExpense?.staffName || 'Staff'}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2 text-xs">
            <div>
              <Label className="text-foreground mb-1 block font-medium">Expense Date</Label>
              <Input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-foreground mb-1 block font-medium">Amount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="1"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div>
              <Label className="text-foreground mb-1 block font-medium">Category</Label>
              <Select value={editCategory} onValueChange={setEditCategory}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat} className="text-xs">
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-foreground mb-1 block font-medium">Reason / Note</Label>
              <Input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setEditingExpense(null)}
              className="border-border/60 text-foreground hover:bg-muted text-xs min-h-[40px] sm:min-h-0 sm:h-9 w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveEdit}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs min-h-[40px] sm:min-h-0 sm:h-9 w-full sm:w-auto"
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Settle Month Confirmation Modal */}
      <Dialog open={isSettleModalOpen} onOpenChange={(open) => { if (!isSettling) setIsSettleModalOpen(open); }}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90vh] overflow-y-auto bg-card text-card-foreground border border-border/60 p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              Confirm Monthly Settlement — {monthName} {selectedYear}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Review and record monthly settlement for <strong className="text-foreground">{selectedStaff?.name || 'Staff'}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 space-y-2">
              <div className="flex justify-between text-muted-foreground">
                <span>Staff Member:</span>
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  {selectedStaff?.name || 'Staff'}
                  {staffType === 'ADMIN_STAFF' && <Badge className="bg-amber-500 text-slate-950 text-[10px] py-0 font-bold">Admin Staff</Badge>}
                  {staffType === 'MANAGER_STAFF' && <Badge className="bg-indigo-500 text-white text-[10px] py-0 font-bold">Manager Staff</Badge>}
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>
                  {staffType === 'ADMIN_STAFF' ? 'Admin Share (100%):' : staffType === 'MANAGER_STAFF' ? 'Manager Earnings (100%):' : 'Gross Commission (45%):'}
                </span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  ₹{(staffType === 'ADMIN_STAFF' ? monthTotals.totalAdminShare : staffGrossCommission).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Deductible Expenses:</span>
                <span className="font-mono text-rose-600 dark:text-rose-400 font-bold">- ₹{settlementExpenseDeduction.toLocaleString('en-IN')}</span>
              </div>
              {staffOutstandingCredits > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Loan Recovery:</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400 font-bold">- ₹{settlementLoanDeduction.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="border-t border-border/60 pt-2 flex justify-between font-bold text-sm">
                <span className={staffType === 'ADMIN_STAFF' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {staffType === 'ADMIN_STAFF' ? 'Net Admin Retained:' : 'Net Staff Payout:'}
                </span>
                <span className={`font-mono ${staffType === 'ADMIN_STAFF' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  ₹{(staffType === 'ADMIN_STAFF' ? settlementAdminCommission : settlementStaffPayment).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {monthTotals.totalExpenses > 0 && (
              <label className="flex items-start gap-3 p-3 rounded-xl bg-rose-500/5 border border-rose-500/25 cursor-pointer focus-within:ring-2 focus-within:ring-rose-500/30">
                <input
                  type="checkbox"
                  checked={settleExpenseDeduction}
                  onChange={(e) => setSettleExpenseDeduction(e.target.checked)}
                  className="mt-0.5 rounded border-rose-400 text-rose-500 focus:ring-rose-400 h-4 w-4"
                />
                <span className="min-w-0">
                  <span className="block text-xs text-foreground font-semibold">Deduct expenses in this settlement</span>
                  <span className="block mt-0.5 text-[11px] leading-4 text-muted-foreground">
                    Untick to carry ₹{monthTotals.totalExpenses.toLocaleString('en-IN')} to {new Date(selectedYear, selectedMonth, 1).toLocaleString('default', { month: 'long', year: 'numeric' })}.
                  </span>
                </span>
              </label>
            )}

            {staffOutstandingCredits > 0 && (
              <label className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 cursor-pointer focus-within:ring-2 focus-within:ring-amber-500/30">
                <input
                  type="checkbox"
                  checked={settleLoanDeduction}
                  onChange={(e) => setSettleLoanDeduction(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-500 focus:ring-amber-400 h-4 w-4"
                />
                <span className="min-w-0">
                  <span className="block text-xs text-foreground font-semibold">Recover credit / loan in this settlement</span>
                  <span className="block mt-0.5 text-[11px] leading-4 text-muted-foreground">
                    Untick to keep the ₹{staffOutstandingCredits.toLocaleString('en-IN')} balance pending for next month.
                  </span>
                </span>
              </label>
            )}

            <div className="p-3 rounded-xl bg-muted/60 border border-border/60 flex justify-between items-center">
              <span className="text-xs text-amber-700 dark:text-amber-400 font-bold">Final Admin Commission:</span>
              <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400 text-base">
                ₹{settlementAdminCommission.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => { if (!isSettling) setIsSettleModalOpen(false); }}
              disabled={isSettling}
              className="border-border/60 text-foreground hover:bg-muted text-xs min-h-[40px] sm:min-h-0 sm:h-9 w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              onClick={handleExecuteSettlement}
              disabled={isSettling}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs min-h-[40px] sm:min-h-0 sm:h-9 w-full sm:w-auto shadow-xs"
            >
              {isSettling ? 'Recording Settlement…' : 'Confirm Settlement'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Settlement Success Receipt Dialog */}
      <Dialog open={settlementSuccessReceipt !== null} onOpenChange={() => setSettlementSuccessReceipt(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto bg-card text-card-foreground border-amber-500/40 p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-amber-600 dark:text-amber-400 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" />
              Payout Summary
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Settlement record for {settlementSuccessReceipt?.staffName}. This summary does not record a separate salary payment.
            </DialogDescription>
          </DialogHeader>

          {settlementSuccessReceipt && (
            <div className="p-4 rounded-xl bg-muted/40 border border-border/60 space-y-2.5 text-xs">
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-muted-foreground">Staff Member:</span>
                <span className="font-bold text-foreground">{settlementSuccessReceipt.staffName}</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-muted-foreground">Settlement Period:</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">{settlementSuccessReceipt.month}</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-muted-foreground">Total Bookings (100%):</span>
                <span className="font-mono text-foreground font-semibold">₹{settlementSuccessReceipt.totalEarnings.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-muted-foreground">Expenses Deducted:</span>
                <span className="font-mono text-foreground font-semibold">₹{settlementSuccessReceipt.deductedExpenses.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-muted-foreground">Credit / Loan Recovered:</span>
                <span className="font-mono text-foreground font-semibold">₹{settlementSuccessReceipt.recoveredLoan.toLocaleString('en-IN')}</span>
              </div>
              {(settlementSuccessReceipt.carriedExpenses > 0 || settlementSuccessReceipt.carriedLoan > 0) && (
                <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-200 space-y-1">
                  {settlementSuccessReceipt.carriedExpenses > 0 && <p>Expenses carried forward: ₹{settlementSuccessReceipt.carriedExpenses.toLocaleString('en-IN')}</p>}
                  {settlementSuccessReceipt.carriedLoan > 0 && <p>Credit / loan carried forward: ₹{settlementSuccessReceipt.carriedLoan.toLocaleString('en-IN')}</p>}
                </div>
              )}
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Final Staff Payment:</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">₹{settlementSuccessReceipt.finalStaffPayment.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between border-b border-border/40 pb-1.5">
                <span className="text-amber-600 dark:text-amber-400 font-semibold">Final Admin Commission:</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">₹{settlementSuccessReceipt.finalAdminCommission.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between pt-1 text-[11px] text-muted-foreground">
                <span>Recorded At:</span>
                <span>{settlementSuccessReceipt.settledAt}</span>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              onClick={() => setSettlementSuccessReceipt(null)}
              className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs min-h-[40px] sm:min-h-0 sm:h-9"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Staff Loan Modal if admin wants to view ledger */}
      {creditModalStaff && (
        <StaffCreditModal
          staff={creditModalStaff}
          isOpen={true}
          onClose={() => setCreditModalStaff(null)}
        />
      )}
    </div>
  );
}
