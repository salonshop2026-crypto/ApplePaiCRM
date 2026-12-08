import {collectedReceipts,businessCalendarDate} from '@/utils/reporting';
import {useTally} from '@/contexts/TallyContext';
import {useActiveBranch} from '@/hooks/useActiveBranch';
import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import React, { useState, useEffect } from 'react';
import { useStaff } from '@/contexts/StaffContext';
import { useInventory } from '@/contexts/InventoryContext';
import { useAppointments } from '@/contexts/AppointmentsContext';
import { useStore } from '@/contexts/StoreContext';
import { 
  Calculator, 
  DollarSign, 
  Zap, 
  Building2, 
  Boxes, 
  ReceiptText, 
  TrendingUp, 
  TrendingDown, 
  Plus, 
  Trash2, 
  UserCheck, 
  Search, 
  Calendar as CalendarIcon, 
  CheckCircle2, 
  Sparkles,
  PieChart,
  ArrowUpRight,
  ArrowDownRight,
  Info
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { fetchStaffExpenses, subscribeToStaffExpenses, type StaffDailyExpense } from '@/services/staffExpenseService';
import { readAllRows } from '@/services/paginatedRead';
import {
  getActiveShopIdSync,
  reportPersistenceError,
  subscribeToActiveShop,
} from '@/services/salonDataService';

interface MiscExpense {
  id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  notes?: string;
}

type PaymentStatus = 'paid' | 'pending';
type ExpenseType = 'salary' | 'electricity' | 'rent' | 'material' | 'misc';

interface OperationalExpenseRow {
  id: string;
  expense_type: ExpenseType;
  reference_id: string;
  title: string;
  category: string;
  amount: number | string;
  quantity: number | string | null;
  payment_status: PaymentStatus;
  expense_date: string;
  notes: string | null;
}

export default function Expenses() {
  const { employees } = useStaff();
  const { items: inventoryItems } = useInventory();
  const { appointments } = useAppointments();
  const { orders } = useStore();
  const [activeShopId, setActiveShopId] = useState(() => getActiveShopIdSync());
  const [expensesLoading, setExpensesLoading] = useState(isSupabaseConfigured);

  // Date Filtering State
  const currentDate = businessCalendarDate();
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState<string>(String(currentDate.getFullYear()));

  const [staffExpenses, setStaffExpenses] = useState<StaffDailyExpense[]>([]);
  const [materialLedger, setMaterialLedger] = useState<Array<{item_id:string;action:string;in_use_before:number|string;in_use_after:number|string}>>([]);
  const [derivedScope, setDerivedScope] = useState('');

  // 2. Electricity & Rent Bills State
  const [electricityBill, setElectricityBill] = useState(0);

  const [electricityStatus, setElectricityStatus] = useState<PaymentStatus>('pending');

  const [shopRent, setShopRent] = useState(0);

  const [rentStatus, setRentStatus] = useState<PaymentStatus>('pending');

  // 4. Miscellaneous Expenses State
  const [miscExpenses, setMiscExpenses] = useState<MiscExpense[]>([]);

  // Material cost search filter
  const [inventorySearch, setInventorySearch] = useState('');

  // New Misc Expense Form Modal State
  const [isAddMiscOpen, setIsAddMiscOpen] = useState(false);
  const [newMiscTitle, setNewMiscTitle] = useState('');
  const [newMiscCategory, setNewMiscCategory] = useState('General');
  const [newMiscAmount, setNewMiscAmount] = useState('');
  const [newMiscDate, setNewMiscDate] = useState(new Date().toISOString().split('T')[0]);
  const [newMiscNotes, setNewMiscNotes] = useState('');

  useEffect(() => subscribeToActiveShop(setActiveShopId), []);

  const expenseVersion=React.useRef(0);
  const loadedExpenseScopeRef=React.useRef('');
  const expenseMonth = `${selectedYear}-${selectedMonth}-01`;

  const loadExpenses = React.useCallback(async () => {
    if (!isSupabaseConfigured) {
      setExpensesLoading(false);
      return;
    }
    const request=++expenseVersion.current;
    // Keep the current cards visible during a background refresh.
    if (loadedExpenseScopeRef.current !== activeShopId+':'+expenseMonth) setExpensesLoading(true);
    const { data, error } = await supabase
      .from('operational_expenses')
      .select('id, expense_type, reference_id, title, category, amount, quantity, payment_status, expense_date, notes')
      .eq('shop_id', activeShopId)
      .eq('expense_month', expenseMonth)
      .order('expense_date', { ascending: false });

    if(request!==expenseVersion.current||getActiveShopIdSync()!==activeShopId)return;
    if (error) {
      reportPersistenceError('public.operational_expenses:select', error);
      if (loadedExpenseScopeRef.current !== activeShopId+':'+expenseMonth) {
        toast.error('Could not load live expenses for this shop.');
      }
      setExpensesLoading(false);
      return;
    }

    loadedExpenseScopeRef.current=activeShopId+':'+expenseMonth;
    const rows = (data ?? []) as OperationalExpenseRow[];
    const nextMisc: MiscExpense[] = [];
    let nextElectricity = 0;
    let nextElectricityStatus: PaymentStatus = 'pending';
    let nextRent = 0;
    let nextRentStatus: PaymentStatus = 'pending';

    rows.forEach((row) => {
      const amount = Number(row.amount) || 0;
      if (row.expense_type === 'electricity') {
        nextElectricity = amount;
        nextElectricityStatus = row.payment_status;
      }
      if (row.expense_type === 'rent') {
        nextRent = amount;
        nextRentStatus = row.payment_status;
      }
      if (row.expense_type === 'misc') {
        nextMisc.push({
          id: row.id,
          title: row.title,
          category: row.category,
          amount,
          date: row.expense_date,
          notes: row.notes || undefined,
        });
      }
    });

    setMiscExpenses(nextMisc);
    setElectricityBill(nextElectricity);
    setElectricityStatus(nextElectricityStatus);
    setShopRent(nextRent);
    setRentStatus(nextRentStatus);
    setExpensesLoading(false);
  }, [activeShopId, expenseMonth]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  // Keep this dashboard in sync with writes from other admin/manager sessions.
  // Re-read the selected shop/month after any change for this shop so updates,
  // deletes, and inserts all use the same mapping as the initial load.
  useEffect(() => {
    // Unfiltered events include DELETE; the read stays scoped to shop/month.
    return subscribeTableRefresh(['operational_expenses'], loadExpenses, { pollIntervalMs: 60_000 });
  }, [activeShopId, selectedYear, selectedMonth, loadExpenses]);

  const saveReferencedExpense = async (
    expenseType: Exclude<ExpenseType, 'misc'>,
    referenceId: string,
    title: string,
    amount: number,
    paymentStatus: PaymentStatus = 'pending',
    quantity: number | null = null,
  ) => {
    if (!isSupabaseConfigured) {toast.error('Expense changes require a database connection.');return false;}
    const existing = await supabase
      .from('operational_expenses')
      .select('id')
      .eq('shop_id', activeShopId)
      .eq('expense_month', expenseMonth)
      .eq('expense_type', expenseType)
      .eq('reference_id', referenceId)
      .maybeSingle();
    if (existing.error) {
      reportPersistenceError('public.operational_expenses:lookup', existing.error);
      return false;
    }
    const payload = {
      shop_id: activeShopId,
      expense_month: expenseMonth,
      expense_date: expenseMonth,
      expense_type: expenseType,
      reference_id: referenceId,
      title,
      category: expenseType,
      amount,
      quantity,
      payment_status: paymentStatus,
      updated_at: new Date().toISOString(),
    };
    const result = existing.data?.id
      ? await supabase.from('operational_expenses').update(payload).eq('id', existing.data.id).eq('shop_id',activeShopId).select('id').maybeSingle()
      : await supabase.from('operational_expenses').insert(payload).select('id').single();
    if (result.error) {
      reportPersistenceError('public.operational_expenses:save', result.error);
      toast.error('Expense could not be saved.');
      return false;
    }
    if (!result.data?.id) {
      toast.error('No expense was saved. Check your access to this shop and try again.');
      return false;
    }
    await loadExpenses();
    return true;
  };

  const liveScope = React.useRef('');
  liveScope.current = `${activeShopId}:${selectedYear}-${selectedMonth}`;
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const scope = liveScope.current;
    setDerivedScope('');
    const load = async () => {
      try {
        const monthStart = `${selectedYear}-${selectedMonth}-01`;
        const monthEnd = new Date(Date.UTC(Number(selectedYear), Number(selectedMonth), 1)).toISOString().slice(0, 10);
        const [expenseRows, ledgerResult] = await Promise.all([
          fetchStaffExpenses(activeShopId, undefined, `${selectedYear}-${selectedMonth}`),
          readAllRows<{item_id:string;action:string;in_use_before:number|string;in_use_after:number|string}>(
            supabase.from('inventory_stock_ledger').select('item_id,action,in_use_before,in_use_after',{count:'exact'})
              .eq('shop_id',activeShopId).in('action',['open','return'])
              .gte('created_at',`${monthStart}T00:00:00+05:30`).lt('created_at',`${monthEnd}T00:00:00+05:30`)
              .order('created_at',{ascending:true})
          ),
        ]);
        if (ledgerResult.error) throw ledgerResult.error;
        if (liveScope.current !== scope) return;
        setStaffExpenses(expenseRows);
        setMaterialLedger(ledgerResult.data || []);
        setDerivedScope(scope);
      } catch (error) {
        if (liveScope.current === scope) toast.error(error instanceof Error ? error.message : 'Could not load live salary and material costs.');
      }
    };
    void load();
    const unsubscribe = subscribeToStaffExpenses(() => { void load(); });
    const unsubscribeInventory = subscribeTableRefresh(
      ['inventory_stock_ledger'], load, { pollIntervalMs: 60_000 },
    );
    return () => { unsubscribe(); unsubscribeInventory(); };
  }, [activeShopId, selectedYear, selectedMonth]);

  // Add new Miscellaneous Expense
  const handleAddMiscExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMiscTitle.trim() || !newMiscAmount || Number(newMiscAmount) <= 0) {
      toast.error('Please provide a valid title and cost amount.');
      return;
    }

    const payload = {
      shop_id: activeShopId,
      expense_month: `${newMiscDate.slice(0, 7)}-01`,
      expense_date: newMiscDate,
      expense_type: 'misc' as const,
      reference_id: '',
      title: newMiscTitle.trim(),
      category: newMiscCategory,
      amount: Number(newMiscAmount),
      payment_status: 'paid' as const,
      notes: newMiscNotes.trim() || null,
    };

    if (!isSupabaseConfigured) { toast.error('Expense changes require a database connection.'); return; }
    const { data, error } = await supabase
      .from('operational_expenses')
      .insert(payload)
      .select('id')
      .single();
    if (error || !data) {
      if (error) reportPersistenceError('public.operational_expenses:insert', error);
      toast.error('Expense could not be saved.');
      return;
    }

    await loadExpenses();
    if (payload.expense_month !== expenseMonth) {
      toast.info('Saved for another month. Select that month to view this expense.');
    }
    toast.success('Miscellaneous expense added successfully!');
    
    // Reset Form
    setNewMiscTitle('');
    setNewMiscCategory('General');
    setNewMiscAmount('');
    setNewMiscNotes('');
    setIsAddMiscOpen(false);
  };

  // Delete Miscellaneous Expense
  const handleDeleteMisc = async (id: string) => {
    if (!isSupabaseConfigured) { toast.error('Expense changes require a database connection.'); return; }
    const { data, error } = await supabase.from('operational_expenses').delete().eq('id', id).eq('shop_id', activeShopId).select('id').maybeSingle();
    if (error) {
      reportPersistenceError('public.operational_expenses:delete', error);
      toast.error('Expense could not be removed.');
      return;
    }
    if (!data?.id) { toast.error('Expense was not removed. Check your access to this shop.'); return; }
    await loadExpenses();
    toast.success('Expense item removed.');
  };

  // --- Financial Calculations for Selected Month & Year ---
  const formattedPeriodKey = `${selectedYear}-${selectedMonth}`;

  const {tallyItems}=useTally();const reportingBranch=useActiveBranch();
  const monthlyReceipts=collectedReceipts(tallyItems,orders,reportingBranch).filter(row=>row.date.startsWith(formattedPeriodKey));
  const monthlyAppointmentRevenue=monthlyReceipts.filter(row=>row.kind==='appointment').reduce((sum,row)=>sum+row.totalCost,0);
  const monthlyStoreRevenue=monthlyReceipts.filter(row=>row.kind==='store').reduce((sum,row)=>sum+row.totalCost,0);
  const totalMonthlyRevenue=monthlyAppointmentRevenue+monthlyStoreRevenue;
  const currentDerivedScope = `${activeShopId}:${formattedPeriodKey}`;
  const branchEmployees = employees.filter(emp => !emp.shopId || Number(emp.shopId) === activeShopId);
  const salaryBreakdown = branchEmployees.map(emp => {
    const dailyPaid = new Map<string, number>();
    for (const apt of appointments) {
      if (!apt.date.startsWith(formattedPeriodKey) || apt.status === 'cancelled' || apt.paymentReconciliationRequired || Number(apt.paidAmount || 0) <= 0) continue;
      if (apt.shopId && Number(apt.shopId) !== activeShopId) continue;
      const staffId = String(apt.employeeId || '').toLowerCase();
      const staffName = String(apt.employeeName || '').toLowerCase();
      if (staffId !== String(emp.id).toLowerCase() && staffId !== emp.name.toLowerCase() && staffName !== emp.name.toLowerCase() && staffId !== String(emp.userName || '').toLowerCase()) continue;
      dailyPaid.set(apt.date, (dailyPaid.get(apt.date) || 0) + Number(apt.paidAmount));
    }
    const gross = [...dailyPaid.values()].reduce((sum, paid) => sum + (emp.staffType === 'ADMIN_STAFF' ? 0 : emp.staffType === 'MANAGER_STAFF' ? paid : paid - Math.round(paid * 0.55)), 0);
    const deductions = (derivedScope === currentDerivedScope ? staffExpenses : [])
      .filter(row => row.staffId === emp.id && (row.deferredToMonth ? row.deferredToMonth.startsWith(formattedPeriodKey) : row.date.startsWith(formattedPeriodKey)))
      .reduce((sum, row) => sum + row.amount, 0);
    const loan = Math.min(Math.max(0, gross - deductions), Number(emp.credits || 0));
    return { emp, gross, deductions, loan, net: Math.max(0, gross - deductions - loan) };
  });
  const totalSalaries = derivedScope === currentDerivedScope ? salaryBreakdown.reduce((sum, row) => sum + row.net, 0) : 0;

  // Electricity & Rent
  const totalElectricity = electricityBill;
  const totalRent = shopRent;

  // Material Costs Total
  const materialQuantities = new Map<string, number>();
  if (derivedScope === currentDerivedScope) {
    for (const row of materialLedger) {
      const delta = Number(row.in_use_after) - Number(row.in_use_before);
      if (!Number.isFinite(delta)) continue;
      materialQuantities.set(row.item_id, (materialQuantities.get(row.item_id) || 0) + delta);
    }
  }
  const totalMaterialCost = inventoryItems.filter(item => !item.shopId || Number(item.shopId) === activeShopId)
    .reduce((sum, item) => sum + Math.max(0, materialQuantities.get(item.id) || 0) * Number(item.cost || 0), 0);

  // Miscellaneous Total
  const totalMiscCost = miscExpenses
    .filter(item => !item.date || item.date.startsWith(formattedPeriodKey))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  // Grand Total Expenses
  const totalExpenses = totalSalaries + totalElectricity + totalRent + totalMaterialCost + totalMiscCost;

  // Net Revenue = Total Revenue - Total Expenses
  const netRevenue = totalMonthlyRevenue - totalExpenses;
  const profitMargin = totalMonthlyRevenue > 0 ? ((netRevenue / totalMonthlyRevenue) * 100).toFixed(1) : '0';

  // Filtered Inventory items for Material Cost tab
  const filteredInventory = inventoryItems.filter(item => 
    (!item.shopId || Number(item.shopId) === activeShopId) && (item.name.toLowerCase().includes(inventorySearch.toLowerCase()) ||
    item.category.toLowerCase().includes(inventorySearch.toLowerCase()) ||
    (item.brand && item.brand.toLowerCase().includes(inventorySearch.toLowerCase())))
  );

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {expensesLoading && (
        <p className="text-xs text-muted-foreground" role="status">Loading live shop expenses…</p>
      )}
      {/* Top Title & Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-4 sm:p-6 rounded-2xl text-white shadow-xl border border-slate-800">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
              <Calculator className="h-5 w-5 sm:h-6 sm:w-6" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-300 bg-clip-text text-transparent">
                Expenses & Net Revenue
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Manage staff monthly salaries, utility bills, shop rent, material costs & custom expenses.
              </p>
            </div>
          </div>
        </div>

        {/* Month & Year Selector */}
        <div className="flex items-center gap-2 bg-slate-800/80 p-1.5 rounded-xl border border-slate-700 shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <CalendarIcon className="h-4 w-4 text-amber-400 ml-2 shrink-0" />
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[110px] sm:w-[120px] h-8 text-xs bg-slate-900 border-slate-700 text-white font-medium">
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
            <SelectTrigger className="w-[84px] sm:w-[90px] h-8 text-xs bg-slate-900 border-slate-700 text-white font-medium">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2024">2024</SelectItem>
              <SelectItem value="2025">2025</SelectItem>
              <SelectItem value="2026">2026</SelectItem>
              <SelectItem value="2027">2027</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Main Net Revenue Financial Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-3.5 sm:gap-5">
        {/* Total Monthly Revenue Card */}
        <Card className="min-h-48 h-full flex flex-col bg-gradient-to-br from-emerald-950/40 via-background to-emerald-900/10 border-emerald-500/20 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl -mr-6 -mt-6 pointer-events-none" />
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Total Monthly Revenue
            </CardTitle>
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shrink-0">
              <TrendingUp className="h-4 w-4" />
            </span>
          </CardHeader>
          <CardContent className="mt-auto">
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 truncate">
              ₹{totalMonthlyRevenue.toLocaleString('en-IN')}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-2 text-[11px] text-muted-foreground">
              <span className="font-semibold text-foreground">Appointments: ₹{monthlyAppointmentRevenue.toLocaleString('en-IN')}</span>
              <span>•</span>
              <span className="font-semibold text-foreground">Store: ₹{monthlyStoreRevenue.toLocaleString('en-IN')}</span>
            </div>
          </CardContent>
        </Card>

        {/* Total Monthly Expenses Card */}
        <Card className="min-h-48 h-full flex flex-col bg-gradient-to-br from-rose-950/40 via-background to-rose-900/10 border-rose-500/20 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/10 rounded-full blur-2xl -mr-6 -mt-6 pointer-events-none" />
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Total Monthly Expenses
            </CardTitle>
            <span className="p-2 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 shrink-0">
              <TrendingDown className="h-4 w-4" />
            </span>
          </CardHeader>
          <CardContent className="mt-auto">
            <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 truncate">
              ₹{totalExpenses.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Sum of Salaries, Electricity, Rent, Materials & Misc Costs
            </p>
          </CardContent>
        </Card>

        {/* Net Revenue Formula Card */}
        <Card className={`min-h-48 h-full flex flex-col shadow-xl border relative overflow-hidden ${
          netRevenue >= 0 
            ? 'bg-gradient-to-br from-amber-950/40 via-background to-amber-900/10 border-amber-500/30' 
            : 'bg-gradient-to-br from-red-950/40 via-background to-red-900/10 border-red-500/30'
        }`}>
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/10 rounded-full blur-2xl -mr-6 -mt-6 pointer-events-none" />
          <CardHeader className="pb-2 flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Net Revenue (Profit / Loss)
              </CardTitle>
              <p className="text-[10px] text-amber-500 font-mono mt-0.5">
                Total Revenue - Total Expenses
              </p>
            </div>
            <Badge variant={netRevenue >= 0 ? 'default' : 'destructive'} className="font-bold text-xs py-1 shrink-0">
              {netRevenue >= 0 ? (
                <span className="flex items-center gap-1">
                  <ArrowUpRight className="h-3.5 w-3.5" /> Profit {profitMargin}%
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <ArrowDownRight className="h-3.5 w-3.5" /> Loss
                </span>
              )}
            </Badge>
          </CardHeader>
          <CardContent className="mt-auto">
            <div className={`text-2xl sm:text-3xl font-black truncate ${netRevenue >= 0 ? 'text-amber-500' : 'text-red-500'}`}>
              ₹{netRevenue.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
              <Info className="h-3 w-3 text-amber-400 shrink-0" />
              <span>Net balance for {new Date(Number(selectedYear), Number(selectedMonth) - 1).toLocaleString('default', { month: 'long' })} {selectedYear}</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Category Expenses Tabs */}
      <Tabs defaultValue="salary" className="w-full space-y-6">
        <div className="overflow-x-auto scrollbar-none pb-1 sm:pb-0 max-w-full">
          <TabsList className="inline-flex md:grid md:grid-cols-5 w-max md:w-full h-auto p-1.5 bg-muted/70 rounded-2xl border border-border/60">
            <TabsTrigger value="salary" className="py-2.5 px-3.5 md:px-3 text-xs font-bold gap-2 rounded-xl whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <UserCheck className="h-4 w-4 text-amber-500" />
              <span>Salary</span>
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5">
                ₹{(totalSalaries/1000).toFixed(0)}k
              </Badge>
            </TabsTrigger>

            <TabsTrigger value="electricity" className="py-2.5 px-3.5 md:px-3 text-xs font-bold gap-2 rounded-xl whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Zap className="h-4 w-4 text-yellow-500" />
              <span>Electricity Bill</span>
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5">
                ₹{(totalElectricity/1000).toFixed(1)}k
              </Badge>
            </TabsTrigger>

            <TabsTrigger value="rent" className="py-2.5 px-3.5 md:px-3 text-xs font-bold gap-2 rounded-xl whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Building2 className="h-4 w-4 text-blue-500" />
              <span>Shop Rent</span>
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5">
                ₹{(totalRent/1000).toFixed(0)}k
              </Badge>
            </TabsTrigger>

            <TabsTrigger value="material" className="py-2.5 px-3.5 md:px-3 text-xs font-bold gap-2 rounded-xl whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Boxes className="h-4 w-4 text-purple-500" />
              <span>Material Cost</span>
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5">
                ₹{(totalMaterialCost/1000).toFixed(1)}k
              </Badge>
            </TabsTrigger>

            <TabsTrigger value="misc" className="py-2.5 px-3.5 md:px-3 text-xs font-bold gap-2 rounded-xl whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <ReceiptText className="h-4 w-4 text-emerald-500" />
              <span>Miscellaneous</span>
              <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5">
                ₹{(totalMiscCost/1000).toFixed(1)}k
              </Badge>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 1. SALARY TAB CONTENT */}
        <TabsContent value="salary" className="space-y-4">
          <Card className="border-border/60">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-amber-500" /> Staff Monthly Salaries
                </CardTitle>
                <CardDescription className="text-xs">
                  Net commission earned this month from paid appointments, after staff expenses and loan deductions.
                </CardDescription>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-muted-foreground font-semibold">Total Salary Expense</p>
                <p className="text-lg font-black text-amber-500">₹{totalSalaries.toLocaleString('en-IN')}</p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {salaryBreakdown.map(({emp, gross, deductions, loan, net}) => {
                  return (
                    <div key={emp.id} className="p-4 rounded-2xl bg-muted/30 border border-border/60 flex flex-col justify-between space-y-4 hover:border-amber-500/40 transition-all">
                      <div className="flex items-center space-x-3">
                        <Avatar className="h-12 w-12 border-2 border-amber-500/30">
                          <AvatarImage src={emp.photo} alt={emp.name} />
                          <AvatarFallback className="bg-amber-500 text-slate-950 font-bold">
                            {emp.name.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <h4 className="text-sm font-bold">{emp.name}</h4>
                          <p className="text-xs text-muted-foreground font-medium">{emp.role}</p>
                          <Badge variant={emp.available ? "outline" : "secondary"} className="text-[10px] mt-1">
                            {emp.available ? 'Active Staff' : 'On Leave'}
                          </Badge>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border/40 space-y-1.5">
                        <p className="text-xs text-muted-foreground">Gross commission ₹{gross.toLocaleString('en-IN')}</p>
                        <p className="text-xs text-muted-foreground">Staff expenses ₹{deductions.toLocaleString('en-IN')} · Loan ₹{loan.toLocaleString('en-IN')}</p>
                        <p className="text-sm font-bold text-amber-600">Net salary ₹{(derivedScope === currentDerivedScope ? net : 0).toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. ELECTRICITY BILL TAB CONTENT */}
        <TabsContent value="electricity" className="space-y-4">
          <Card className="border-border/60">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Zap className="h-5 w-5 text-yellow-500" /> Monthly Electricity Bill
                </CardTitle>
                <CardDescription className="text-xs">
                  Record and manage utility electricity charges for the salon shop location.
                </CardDescription>
              </div>
              <Badge variant={electricityStatus === 'paid' ? 'default' : 'destructive'} className="text-xs px-3 py-1 w-fit">
                {electricityStatus === 'paid' ? 'Paid ✓' : 'Payment Due'}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Electricity Bill Amount (₹)</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">₹</span>
                    <Input
                      type="number"
                      value={electricityBill}
                      onChange={(e) => setElectricityBill(Math.max(0, Number(e.target.value) || 0))}
                      className="pl-8 text-base font-black h-11 bg-background focus-visible:ring-amber-500"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">Admin entered bill for {selectedMonth}/{selectedYear}</p>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold">Payment Status</Label>
                  <Select value={electricityStatus} onValueChange={(val: PaymentStatus) => setElectricityStatus(val)}>
                    <SelectTrigger className="h-11 text-xs font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid">Paid ✓</SelectItem>
                      <SelectItem value="pending">Pending / Due ⚠️</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 max-w-2xl">
                <div>
                  <p className="text-xs font-bold">Total Electricity Cost for Month</p>
                  <p className="text-2xl font-black text-yellow-500">₹{totalElectricity.toLocaleString('en-IN')}</p>
                </div>
                <Button size="sm" onClick={() => void saveReferencedExpense('electricity', 'monthly-electricity', 'Electricity bill', electricityBill, electricityStatus).then((saved) => saved && toast.success('Electricity bill saved to live expenses.'))} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs w-full sm:w-auto">
                  Save Changes
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. SHOP RENT TAB CONTENT */}
        <TabsContent value="rent" className="space-y-4">
          <Card className="border-border/60">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-blue-500" /> Monthly Shop Rent
                </CardTitle>
                <CardDescription className="text-xs">
                  Commercial premises shop rent expense configuration.
                </CardDescription>
              </div>
              <Badge variant={rentStatus === 'paid' ? 'default' : 'destructive'} className="text-xs px-3 py-1 w-fit">
                {rentStatus === 'paid' ? 'Paid ✓' : 'Payment Due'}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Monthly Shop Rent Amount (₹)</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">₹</span>
                    <Input
                      type="number"
                      value={shopRent}
                      onChange={(e) => setShopRent(Math.max(0, Number(e.target.value) || 0))}
                      className="pl-8 text-base font-black h-11 bg-background focus-visible:ring-amber-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold">Rent Payment Status</Label>
                  <Select value={rentStatus} onValueChange={(val: PaymentStatus) => setRentStatus(val)}>
                    <SelectTrigger className="h-11 text-xs font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid">Paid ✓</SelectItem>
                      <SelectItem value="pending">Pending / Due ⚠️</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 max-w-2xl">
                <div>
                  <p className="text-xs font-bold">Total Rent Cost for Month</p>
                  <p className="text-2xl font-black text-blue-500">₹{totalRent.toLocaleString('en-IN')}</p>
                </div>
                <Button size="sm" onClick={() => void saveReferencedExpense('rent', 'monthly-rent', 'Shop rent', shopRent, rentStatus).then((saved) => saved && toast.success('Shop rent saved to live expenses.'))} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs w-full sm:w-auto">
                  Save Changes
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. MATERIAL COST TAB CONTENT (Autofetched Inventory) */}
        <TabsContent value="material" className="space-y-4">
          <Card className="border-border/60">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Boxes className="h-5 w-5 text-purple-500" /> Autofetched Material & Inventory Costs
                </CardTitle>
                <CardDescription className="text-xs">
                  Branch materials moved into use this month, including items marked empty. Returned items are excluded.
                </CardDescription>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search material product..."
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    className="pl-9 text-xs h-9 w-full"
                  />
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-[10px] text-muted-foreground font-semibold">Total Material Expense</p>
                  <p className="text-base font-black text-purple-500">₹{totalMaterialCost.toLocaleString('en-IN')}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-xl border border-border/60">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/60 uppercase text-[10px] font-bold text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="py-3 px-4">Product Name</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Unit Price (₹)</th>
                      <th className="py-3 px-4">Qty Used</th>
                      <th className="py-3 px-4 text-right">Total Cost (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredInventory.map(item => {
                      const qty = Math.max(0, materialQuantities.get(item.id) || 0);
                      const cost = (item.cost || 0) * qty;
                      return (
                        <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-4 font-bold flex items-center space-x-3">
                            {item.image && (
                              <img src={item.image} alt={item.name} className="h-8 w-8 rounded-lg object-cover bg-muted shrink-0" />
                            )}
                            <div>
                              <p className="font-bold text-foreground">{item.name}</p>
                              {item.brand && <p className="text-[10px] text-muted-foreground">{item.brand}</p>}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium text-muted-foreground">
                            <Badge variant="outline" className="text-[10px]">{item.category}</Badge>
                          </td>
                          <td className="py-3 px-4 font-semibold text-foreground">
                            ₹{(item.cost || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 font-semibold">{qty.toLocaleString('en-IN')} {item.unit || 'units'}</td>
                          <td className="py-3 px-4 text-right font-black text-purple-600 dark:text-purple-400">
                            ₹{cost.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. MISCELLANEOUS COST TAB CONTENT */}
        <TabsContent value="misc" className="space-y-4">
          <Card className="border-border/60">
            <CardHeader className="flex flex-col sm:flex-row sm:items-start sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <ReceiptText className="h-5 w-5 text-emerald-500" /> Miscellaneous & Custom Expenses
                </CardTitle>
                <CardDescription className="text-xs">
                  Add and track any customized salon operational expenses and their costs.
                </CardDescription>
              </div>

              {/* Add Expense Modal Trigger */}
              <Dialog open={isAddMiscOpen} onOpenChange={setIsAddMiscOpen}>
                <DialogTrigger asChild>
                  <Button className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 w-full sm:w-auto">
                    <Plus className="h-4 w-4" /> Add Custom Expense
                  </Button>
                </DialogTrigger>
                <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
                  <DialogHeader>
                    <DialogTitle className="text-base font-bold">Add Custom Expense</DialogTitle>
                    <DialogDescription className="text-xs">
                      Enter the details of the custom operational expense.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleAddMiscExpense} className="space-y-4 py-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Expense Title</Label>
                      <Input
                        placeholder="e.g. Snack & Coffee Supply, Repair Work"
                        value={newMiscTitle}
                        onChange={(e) => setNewMiscTitle(e.target.value)}
                        className="text-xs"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Category</Label>
                        <Select value={newMiscCategory} onValueChange={setNewMiscCategory}>
                          <SelectTrigger className="text-xs h-9">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="General">General</SelectItem>
                            <SelectItem value="Maintenance">Maintenance</SelectItem>
                            <SelectItem value="Utilities">Utilities</SelectItem>
                            <SelectItem value="Hospitality">Hospitality</SelectItem>
                            <SelectItem value="Marketing">Marketing</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Cost Amount (₹)</Label>
                        <Input
                          type="number"
                          placeholder="Amount in ₹"
                          value={newMiscAmount}
                          onChange={(e) => setNewMiscAmount(e.target.value)}
                          className="text-xs"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Date</Label>
                      <Input
                        type="date"
                        value={newMiscDate}
                        onChange={(e) => setNewMiscDate(e.target.value)}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Notes (Optional)</Label>
                      <Input
                        placeholder="Additional notes or reference no."
                        value={newMiscNotes}
                        onChange={(e) => setNewMiscNotes(e.target.value)}
                        className="text-xs"
                      />
                    </div>

                    <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setIsAddMiscOpen(false)} className="text-xs h-9 min-h-[40px] w-full sm:w-auto">
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 min-h-[40px] w-full sm:w-auto">
                        Save Expense
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {miscExpenses.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-xs">
                  No miscellaneous expenses added for this month.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border/60">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/60 uppercase text-[10px] font-bold text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="py-3 px-4">Title & Notes</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Cost (₹)</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {miscExpenses.map(item => (
                        <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-4 font-bold">
                            <p className="text-foreground">{item.title}</p>
                            {item.notes && <p className="text-[10px] text-muted-foreground font-normal">{item.notes}</p>}
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant="outline" className="text-[10px]">{item.category}</Badge>
                          </td>
                          <td className="py-3 px-4 font-medium text-muted-foreground">{item.date}</td>
                          <td className="py-3 px-4 font-black text-emerald-600 dark:text-emerald-400">
                            ₹{item.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button variant="ghost" size="icon" onClick={() => handleDeleteMisc(item.id)} className="h-8 w-8 min-h-[36px] min-w-[36px] text-red-500 hover:text-red-700 hover:bg-red-50 flex items-center justify-center">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
