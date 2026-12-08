import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { BarChart3, Calendar as CalendarIcon, CalendarRange, ChevronDown, Download, FileSpreadsheet, FileText, Package, Scissors, Search } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toast } from 'sonner';
import { useTally } from '@/contexts/TallyContext';
import { useStore } from '@/contexts/StoreContext';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

type ReportMode = 'daily' | 'monthly' | 'yearly';
type TransactionSource = 'salon' | 'store';
type TransactionStatus = 'completed' | 'pending' | 'cancelled';

interface DisplayTransaction {
  id: string;
  date: string;
  time: string;
  customerName: string;
  reference: string;
  referenceLabel: string;
  details: string;
  detailsLabel: string;
  totalCost: number;
  paymentMethod: string;
  paymentStatus: TransactionStatus;
  orderStatus?: string;
}

interface TransactionsTabProps {
  enableStoreTransactions?: boolean;
}

const MONTHS = [
  ['01', 'January'], ['02', 'February'], ['03', 'March'], ['04', 'April'], ['05', 'May'], ['06', 'June'],
  ['07', 'July'], ['08', 'August'], ['09', 'September'], ['10', 'October'], ['11', 'November'], ['12', 'December'],
] as const;

const dateKey = (value?: string) => value?.split('T')[0] || '';
const safeDateLabel = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : format(parsed, 'dd/MM/yyyy');
};
const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export function TransactionsTab({ enableStoreTransactions = false }: TransactionsTabProps) {
  const { tallyItems } = useTally();
  const { orders } = useStore();
  const today = new Date();
  const [source, setSource] = useState<TransactionSource>('salon');
  const [mode, setMode] = useState<ReportMode>('daily');
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(today);
  const [selectedMonth, setSelectedMonth] = useState(String(today.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState(String(today.getFullYear()));
  const [searchTerm, setSearchTerm] = useState('');

  const salonTransactions = useMemo<DisplayTransaction[]>(() => tallyItems.map(item => ({
      id: `salon-${item.id}`,
      date: dateKey(item.date),
      time: item.time || '—',
      customerName: item.customerName || 'Walk-in customer',
      reference: item.staffName || 'Unassigned',
      referenceLabel: 'Staff',
      details: item.services.map(service => `${service.name} (₹${service.price})`).join(', ') || 'No services recorded',
      detailsLabel: 'Services',
      totalCost: Number(item.totalCost) || 0,
      paymentMethod: String(item.paymentMethod || 'pending'),
      paymentStatus: item.paymentStatus === 'cancelled' ? 'cancelled' : item.paymentStatus === 'completed' ? 'completed' : 'pending',
    })), [tallyItems]);

  const storeTransactions = useMemo<DisplayTransaction[]>(() => orders.map(order => {
    const parsed = new Date(order.orderDate);
    const status: TransactionStatus = order.orderStatus === 'cancelled'
      ? 'cancelled'
      : order.paymentStatus === 'completed' || order.orderStatus === 'completed' ? 'completed' : 'pending';
    return {
      id: `store-${order.id}`,
      date: dateKey(order.orderDate),
      time: Number.isNaN(parsed.getTime()) ? '—' : format(parsed, 'hh:mm a'),
      customerName: order.customerName || 'Store customer',
      reference: order.orderNumber || order.id,
      referenceLabel: 'Order',
      details: order.items.map(item => `${item.productName} × ${item.quantity} (₹${item.price})`).join(', ') || 'No products recorded',
      detailsLabel: 'Products',
      totalCost: Number(order.totalAmount) || 0,
      paymentMethod: order.paymentMethod,
      paymentStatus: status,
      orderStatus: order.orderStatus.replace(/_/g, ' '),
    };
  }), [orders]);

  const activeTransactions = source === 'store' ? storeTransactions : salonTransactions;
  const availableYears = useMemo(() => {
    const years = new Set<string>([String(today.getFullYear())]);
    [...salonTransactions, ...storeTransactions].forEach(item => {
      const year = dateKey(item.date).slice(0, 4);
      if (/^\d{4}$/.test(year)) years.add(year);
    });
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [salonTransactions, storeTransactions, today]);

  const matchesPeriod = (item: DisplayTransaction, period: ReportMode) => {
    const itemDate = dateKey(item.date);
    if (period === 'daily') return selectedDate ? itemDate === format(selectedDate, 'yyyy-MM-dd') : false;
    if (period === 'monthly') return itemDate.startsWith(`${selectedYear}-${selectedMonth}`);
    return itemDate.startsWith(`${selectedYear}-`);
  };

  const periodTransactions = useMemo(
    () => activeTransactions.filter(item => matchesPeriod(item, mode)),
    [activeTransactions, mode, selectedDate, selectedMonth, selectedYear],
  );
  const filteredTransactions = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return periodTransactions;
    return periodTransactions.filter(item => [item.customerName, item.reference, item.details, item.paymentMethod, item.paymentStatus, item.orderStatus || '']
      .some(value => value.toLowerCase().includes(query)));
  }, [periodTransactions, searchTerm]);
  const availableDates = useMemo(() => activeTransactions.map(item => dateKey(item.date)).filter(Boolean)
    .map(value => new Date(`${value}T00:00:00`)).filter(value => !Number.isNaN(value.getTime())), [activeTransactions]);

  const periodLabel = (period: ReportMode) => {
    if (period === 'daily') return selectedDate ? format(selectedDate, 'dd MMM yyyy') : 'Select a date';
    if (period === 'monthly') return `${MONTHS.find(([value]) => value === selectedMonth)?.[1] || selectedMonth} ${selectedYear}`;
    return selectedYear;
  };
  const transactionsForScope = (scope: ReportMode | 'all') => scope === 'all' ? activeTransactions : activeTransactions.filter(item => matchesPeriod(item, scope));
  const exportPrefix = `${source}_${mode}_${mode === 'daily' && selectedDate ? format(selectedDate, 'yyyy-MM-dd') : mode === 'monthly' ? `${selectedYear}_${selectedMonth}` : selectedYear}`;

  const handleExportCSV = (scope: ReportMode | 'all') => {
    if (scope === 'daily' && !selectedDate) return void toast.error('Please select a date first.');
    const items = transactionsForScope(scope);
    if (!items.length) return void toast.error('No records available to export for this selection.');
    const headers = ['Sr. No', 'Date', 'Time', 'Customer', 'Reference Type', 'Reference', 'Detail Type', 'Details', 'Amount (INR)', 'Payment Method', 'Payment Status', 'Order Status'];
    const rows = items.map((item, index) => [index + 1, safeDateLabel(item.date), item.time, item.customerName, item.referenceLabel, item.reference,
      item.detailsLabel, item.details, item.totalCost, item.paymentMethod.toUpperCase(), item.paymentStatus.toUpperCase(), item.orderStatus?.toUpperCase() || '']
      .map(escapeCsv).join(','));
    const blob = new Blob([[headers.map(escapeCsv).join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${scope === 'all' ? `${source}_transactions_all` : exportPrefix}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${items.length} ${source} transactions as CSV.`);
  };

  const handleExportPDF = (scope: ReportMode) => {
    if (scope === 'daily' && !selectedDate) return void toast.error('Please select a date first.');
    const items = transactionsForScope(scope);
    if (!items.length) return void toast.error('No records available to export for this selection.');
    const paid = items.filter(item => item.paymentStatus === 'completed').reduce((sum, item) => sum + item.totalCost, 0);
    const cancelled = items.filter(item => item.paymentStatus === 'cancelled').reduce((sum, item) => sum + item.totalCost, 0);
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(18); doc.setTextColor(217, 119, 6); doc.text('ApplePai SALON MANAGEMENT', 14, 18);
    doc.setFontSize(14); doc.setTextColor(15, 23, 42); doc.text(`${source === 'store' ? 'Store Sales' : 'Salon Appointment'} Transactions`, 14, 27);
    doc.setFontSize(10); doc.setTextColor(100, 116, 139);
    doc.text(`${scope[0].toUpperCase()}${scope.slice(1)} report • ${periodLabel(scope)} • Generated ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 14, 34);
    doc.setTextColor(5, 150, 105); doc.text(`Completed: INR ${paid.toLocaleString('en-IN')}`, 14, 42);
    doc.setTextColor(225, 29, 72); doc.text(`Cancelled: INR ${cancelled.toLocaleString('en-IN')}`, 80, 42);
    autoTable(doc, {
      startY: 48,
      head: [['#', 'Date', 'Time', 'Customer', 'Reference', 'Details', 'Method', 'Status', 'Amount']],
      body: items.map((item, index) => [index + 1, safeDateLabel(item.date), item.time, item.customerName, `${item.referenceLabel}: ${item.reference}`,
        item.details, item.paymentMethod.toUpperCase(), item.orderStatus ? `${item.paymentStatus.toUpperCase()} / ${item.orderStatus.toUpperCase()}` : item.paymentStatus.toUpperCase(),
        `INR ${item.totalCost.toLocaleString('en-IN')}`]),
      theme: 'grid', headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 }, styles: { fontSize: 8, cellPadding: 2.5 },
    });
    doc.save(`${exportPrefix}.pdf`);
    toast.success(`Generated ${scope} ${source} transactions PDF.`);
  };

  const completedTotal = filteredTransactions.filter(item => item.paymentStatus === 'completed').reduce((sum, item) => sum + item.totalCost, 0);
  const pendingTotal = filteredTransactions.filter(item => item.paymentStatus === 'pending').reduce((sum, item) => sum + item.totalCost, 0);
  const cancelledTotal = filteredTransactions.filter(item => item.paymentStatus === 'cancelled').reduce((sum, item) => sum + item.totalCost, 0);

  return <div className="space-y-4 sm:space-y-6">
    <Card className="border-2 border-slate-300 bg-card p-3 shadow-md dark:border-slate-700 sm:p-4">
      <div className="flex min-w-0 flex-col justify-between gap-3 xl:flex-row xl:items-center">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400"><BarChart3 className="h-5 w-5" /></div>
          <div className="min-w-0"><h3 className="truncate text-base font-bold sm:text-lg">Transaction Logs</h3><p className="text-xs text-muted-foreground">Live salon and store payment records</p></div>
        </div>
        {enableStoreTransactions && <div className="grid w-full grid-cols-2 rounded-xl border border-slate-300 bg-muted/60 p-1 dark:border-slate-700 xl:w-auto" aria-label="Transaction type">
          <button type="button" aria-pressed={source === 'salon'} onClick={() => { setSource('salon'); setSearchTerm(''); }} className={cn('flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold transition-colors sm:text-sm', source === 'salon' ? 'bg-card text-amber-700 shadow-sm dark:text-amber-400' : 'text-muted-foreground hover:text-foreground')}><Scissors className="h-4 w-4" /><span>Salon Apt Transactions</span></button>
          <button type="button" aria-pressed={source === 'store'} onClick={() => { setSource('store'); setSearchTerm(''); }} className={cn('flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold transition-colors sm:text-sm', source === 'store' ? 'bg-card text-amber-700 shadow-sm dark:text-amber-400' : 'text-muted-foreground hover:text-foreground')}><Package className="h-4 w-4" /><span>Store Sales Transactions</span></button>
        </div>}
      </div>

      <div className="mt-3 flex min-w-0 flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-800 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="grid grid-cols-3 rounded-lg border border-slate-300 bg-muted/60 p-0.5 dark:border-slate-700">
          {(['daily', 'monthly', 'yearly'] as ReportMode[]).map(period => <button key={period} type="button" onClick={() => setMode(period)} className={cn('flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-bold capitalize transition-colors', mode === period ? 'bg-amber-500 text-amber-950 shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {period === 'daily' ? <CalendarIcon className="h-3.5 w-3.5" /> : period === 'monthly' ? <BarChart3 className="h-3.5 w-3.5" /> : <CalendarRange className="h-3.5 w-3.5" />}{period}
          </button>)}
        </div>

        {mode === 'daily' && <Popover><PopoverTrigger asChild><Button variant="outline" className="h-9 w-full justify-start border-slate-300 text-xs sm:w-[160px]"><CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-amber-500" /><span className="truncate">{selectedDate ? format(selectedDate, 'dd MMM yyyy') : 'Pick a date'}</span></Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={selectedDate} onSelect={setSelectedDate} modifiers={{ hasRecords: availableDates }} modifiersStyles={{ hasRecords: { border: '2px solid #22c55e', borderRadius: '50%' } }} className="rounded-md border" /></PopoverContent></Popover>}
        {mode === 'monthly' && <Select value={selectedMonth} onValueChange={setSelectedMonth}><SelectTrigger className="h-9 w-full border-slate-300 text-xs sm:w-[130px]"><SelectValue /></SelectTrigger><SelectContent>{MONTHS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>}
        {mode !== 'daily' && <Select value={selectedYear} onValueChange={setSelectedYear}><SelectTrigger className="h-9 w-full border-slate-300 text-xs sm:w-[100px]"><SelectValue /></SelectTrigger><SelectContent>{availableYears.map(year => <SelectItem key={year} value={year}>{year}</SelectItem>)}</SelectContent></Select>}

        <div className="relative min-w-0 flex-1 lg:min-w-[190px]"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label={`Search ${source} transactions`} placeholder={`Search ${source} transactions...`} value={searchTerm} onChange={event => setSearchTerm(event.target.value)} className="h-9 w-full border-slate-300 pl-8 text-xs" /></div>
        <DropdownMenu><DropdownMenuTrigger asChild><Button className="h-9 shrink-0 gap-1 bg-amber-500 px-3 text-xs font-bold text-amber-950 hover:bg-amber-600"><Download className="h-4 w-4" />Export<ChevronDown className="h-3 w-3" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">Selected period</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => handleExportCSV(mode)} className="cursor-pointer gap-2 text-xs"><FileSpreadsheet className="h-4 w-4 text-emerald-600" />Export {mode} CSV</DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleExportPDF(mode)} className="cursor-pointer gap-2 text-xs"><FileText className="h-4 w-4 text-rose-600" />Export {mode} PDF</DropdownMenuItem>
          <DropdownMenuSeparator /><DropdownMenuItem onClick={() => handleExportCSV('all')} className="cursor-pointer gap-2 text-xs"><Download className="h-4 w-4" />Export complete history CSV</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
      </div>
    </Card>

    <Card className="border-2 border-slate-300 bg-card p-3 shadow-md dark:border-slate-700 sm:p-4">
      <div className="flex flex-col justify-between gap-1 border-b-2 border-slate-300 pb-3 dark:border-slate-700 sm:flex-row sm:items-center">
        <span className="text-xs font-semibold text-muted-foreground">Showing <strong className="text-foreground">{filteredTransactions.length}</strong> {source === 'store' ? 'Store Sales' : 'Salon Appointment'} Transactions</span>
        <span className="text-xs font-bold text-primary">{periodLabel(mode)}</span>
      </div>
      <div className="divide-y-2 divide-slate-200 dark:divide-slate-800">
        {!filteredTransactions.length ? <div className="py-12 text-center text-xs text-muted-foreground">No {source} transactions found for this {mode} selection.</div> : filteredTransactions.map(transaction => <div key={transaction.id} className="flex flex-col gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="truncate text-sm font-bold">{transaction.customerName}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{safeDateLabel(transaction.date)} • {transaction.time} • {transaction.referenceLabel}: <span className="font-semibold text-foreground">{transaction.reference}</span></p><p className="mt-1 text-[11px] text-muted-foreground">{transaction.detailsLabel}: <span className="font-medium text-foreground/80">{transaction.details}</span></p>{transaction.orderStatus && <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Order: {transaction.orderStatus}</p>}</div>
          <div className="flex shrink-0 items-center justify-between gap-3 sm:block sm:text-right"><p className={cn('text-sm font-extrabold', transaction.paymentStatus === 'cancelled' ? 'text-rose-600 line-through' : 'text-foreground')}>₹{transaction.totalCost.toLocaleString('en-IN')}</p><span className={cn('mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase', transaction.paymentStatus === 'cancelled' ? 'border-rose-300 bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : transaction.paymentStatus === 'pending' ? 'border-amber-300 bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'border-emerald-300 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300')}>{transaction.paymentStatus}</span></div>
        </div>)}
      </div>
      {!!filteredTransactions.length && <div className="mt-4 grid gap-2 rounded-xl border border-slate-300 bg-muted/30 p-3 text-xs dark:border-slate-700 sm:grid-cols-3"><div><span className="text-muted-foreground">Pending: </span><span className="font-bold text-amber-600">₹{pendingTotal.toLocaleString('en-IN')}</span></div><div><span className="text-muted-foreground">Cancelled: </span><span className="font-bold text-rose-600">₹{cancelledTotal.toLocaleString('en-IN')}</span></div><div className="sm:text-right"><span className="font-semibold text-muted-foreground">Completed Revenue: </span><span className="font-extrabold text-emerald-600">₹{completedTotal.toLocaleString('en-IN')}</span></div></div>}
    </Card>
  </div>;
}
