import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  ShoppingBag, 
  Plus, 
  Search, 
  Filter, 
  Calendar, 
  FileText, 
  DollarSign, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Pencil, 
  Trash2, 
  Eye, 
  CreditCard, 
  Building2, 
  Phone, 
  Mail, 
  MapPin, 
  ArrowRight, 
  Printer, 
  Layers, 
  Receipt, 
  Wallet,
  Sparkles,
  X,
  ArrowRightCircle
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatIndianPhoneInput, validateIndianPhone, validateEmail } from '@/utils/validation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { usePurchases, Purchase, PurchaseItem, PaymentStatus } from '@/contexts/PurchasesContext';
import { useInventory } from '@/contexts/InventoryContext';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { createId, subscribeToActiveShop } from '@/services/salonDataService';
import { HistoricalPurchaseReview } from '@/components/InventoryReviews';

const MONTH_NAMES = [
  { value: 'all', label: 'All Months' },
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export default function Purchases() {
  const { purchases, addPurchase, updatePurchase, recordPayment, deletePurchase } = usePurchases();
  const { items: inventoryCatalog } = useInventory();

  // Filters state
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState<string>(String(currentDate.getFullYear()));
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Partially Paid' | 'Pending'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [activePurchase, setActivePurchase] = useState<Purchase | null>(null);

  const requestId = useRef(createId());
  const submitting = useRef(false);
  const [busy,setBusy] = useState(false);
  useEffect(() => { requestId.current=createId(); },[isNewModalOpen,isEditModalOpen,isPaymentModalOpen]);
  useEffect(()=>subscribeToActiveShop(()=>{setIsNewModalOpen(false);setIsEditModalOpen(false);setIsViewModalOpen(false);setIsPaymentModalOpen(false);}),[]);
  // New Purchase Form State
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [purchaseItems, setPurchaseItems] = useState<Array<{ id: string; productName: string; inventoryItemId?: string; unit?: string; quantity: number; rate: number; amount: number }>>([
    { id: 'item-1', productName: '', quantity: 0, rate: 0, amount: 0 }
  ]);
  const [initialPaidAmount, setInitialPaidAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [purchaseNotes, setPurchaseNotes] = useState('');

  // Payment Recording Form State
  const [paymentType, setPaymentType] = useState<'full' | 'partial'>('full');
  const [paymentAmountInput, setPaymentAmountInput] = useState<number>(0);
  const [paymentMethodInput, setPaymentMethodInput] = useState('UPI');
  const [paymentNotesInput, setPaymentNotesInput] = useState('');

  // Edit Purchase Form State
  const [editSupplierName, setEditSupplierName] = useState('');
  const [editSupplierPhone, setEditSupplierPhone] = useState('');
  const [editSupplierEmail, setEditSupplierEmail] = useState('');
  const [editSupplierAddress, setEditSupplierAddress] = useState('');
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editPurchaseDate, setEditPurchaseDate] = useState('');
  const [editItems, setEditItems] = useState<PurchaseItem[]>([]);
  const [editNotes, setEditNotes] = useState('');

  // Calculate Filtered Purchases
  const filteredPurchases = useMemo(() => {
    return purchases.filter(p => {
      // Date filtering
      const [year, month] = (p.purchaseDate || '').split('-');
      if (selectedYear !== 'all' && year !== selectedYear) return false;
      if (selectedMonth !== 'all' && month !== selectedMonth) return false;

      // Status filtering
      if (statusFilter !== 'all' && p.paymentStatus !== statusFilter) return false;

      // Search term filtering
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesSupplier = p.supplierName.toLowerCase().includes(query);
        const matchesInvoice = p.invoiceNumber.toLowerCase().includes(query);
        const matchesPhone = (p.supplierPhone || '').toLowerCase().includes(query);
        const matchesProduct = (p.items || []).some(item => item.productName.toLowerCase().includes(query));
        if (!matchesSupplier && !matchesInvoice && !matchesPhone && !matchesProduct) return false;
      }

      return true;
    }).sort((a, b) => {
      // Keep purchases that still need attention at the top. A balance check is
      // more reliable than the label alone for older or partially-paid records.
      const aIsPaid = (a.balanceAmount || 0) <= 0 || a.paymentStatus === 'Paid';
      const bIsPaid = (b.balanceAmount || 0) <= 0 || b.paymentStatus === 'Paid';

      if (aIsPaid !== bIsPaid) return aIsPaid ? 1 : -1;

      // Within each payment group, show the most recent purchase first.
      return new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime();
    });
  }, [purchases, selectedYear, selectedMonth, statusFilter, searchTerm]);

  // KPI Metrics based on filtered date range
  const metrics = useMemo(() => {
    const totalPurchasesAmount = filteredPurchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0);
    const totalPaidAmount = filteredPurchases.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
    const totalPendingAmount = filteredPurchases.reduce((sum, p) => sum + (p.balanceAmount || 0), 0);
    const uniqueSuppliers = new Set(filteredPurchases.map(p => p.supplierName.trim().toLowerCase())).size;

    return {
      totalPurchasesAmount,
      totalPaidAmount,
      totalPendingAmount,
      count: filteredPurchases.length,
      uniqueSuppliers
    };
  }, [filteredPurchases]);

  // Counts for status pills
  const statusCounts = useMemo(() => {
    const list = purchases.filter(p => {
      const [year, month] = (p.purchaseDate || '').split('-');
      if (selectedYear !== 'all' && year !== selectedYear) return false;
      if (selectedMonth !== 'all' && month !== selectedMonth) return false;
      return true;
    });

    return {
      all: list.length,
      paid: list.filter(p => p.paymentStatus === 'Paid').length,
      partial: list.filter(p => p.paymentStatus === 'Partially Paid').length,
      pending: list.filter(p => p.paymentStatus === 'Pending').length
    };
  }, [purchases, selectedYear, selectedMonth]);

  // Helper to open New Purchase modal
  const handleOpenNewModal = () => {
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    setInvoiceNumber(`INV-${format(new Date(), 'yyyy')}-${randomSuffix}`);
    setSupplierName('');
    setSupplierPhone('');
    setSupplierEmail('');
    setSupplierAddress('');
    setPurchaseDate(format(new Date(), 'yyyy-MM-dd'));
    setPurchaseItems([
      ...inventoryCatalog.map(item => ({ id: item.id, inventoryItemId:item.id, unit:item.unit, productName: item.name, quantity: 0, rate: 0, amount: 0 })),
      { id: `item-${Date.now()}`, productName: '', quantity: 0, rate: 0, amount: 0 }
    ]);
    setInitialPaidAmount(0);
    setPaymentMode('Cash');
    setPurchaseNotes('');
    setIsNewModalOpen(true);
  };

  // Item row operations in New modal
  const handleAddItemRow = () => {
    setPurchaseItems(prev => [
      ...prev,
      { id: `item-${Date.now()}-${prev.length}`, productName: '', quantity: 0, rate: 0, amount: 0 }
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    if (purchaseItems.length === 1) {
      toast.error('At least one product item is required.');
      return;
    }
    setPurchaseItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: 'productName' | 'quantity' | 'rate', value: string | number) => {
    setPurchaseItems(prev => {
      const updated = [...prev];
      const item = { ...updated[index] };
      if (field === 'productName') {
        item.productName = String(value); delete item.inventoryItemId; delete item.unit;
      } else if (field === 'quantity') {
        item.quantity = Math.max(0, Number(value) || 0);
        item.amount = item.quantity * item.rate;
      } else if (field === 'rate') {
        item.rate = Math.max(0, Number(value) || 0);
        item.amount = item.quantity * item.rate;
      }
      updated[index] = item;
      return updated;
    });
  };

  const newTotalAmount = useMemo(() => {
    return Number(purchaseItems.filter(item=>item.productName.trim() && item.quantity>0 && item.rate>0).reduce((sum,item)=>sum+Math.round((item.quantity*item.rate+Number.EPSILON)*100)/100,0).toFixed(2));
  }, [purchaseItems]);

  // Submit New Purchase
  const handleSavePurchase = async () => {
    if (!supplierName.trim()) {
      toast.error('Please enter the supplier name.');
      return;
    }
    if (supplierPhone.trim()) {
      const phoneVal = validateIndianPhone(supplierPhone);
      if (!phoneVal.isValid) {
        toast.error(`Supplier ${phoneVal.error}`);
        return;
      }
    }
    if (supplierEmail.trim()) {
      const emailVal = validateEmail(supplierEmail);
      if (!emailVal.isValid) {
        toast.error(emailVal.error);
        return;
      }
    }
    if (!invoiceNumber.trim()) {
      toast.error('Please enter the invoice number.');
      return;
    }
    const validItems = purchaseItems.filter(i => i.productName.trim() && i.quantity > 0 && i.rate > 0);
    if (validItems.length === 0) {
      toast.error('Please add at least one product with name and rate.');
      return;
    }

    const calculatedPaid = Math.min(newTotalAmount, Math.max(0, Number(initialPaidAmount) || 0));

    if(submitting.current)return; submitting.current=true; setBusy(true);
    try {
      await addPurchase({
        invoiceNumber: invoiceNumber.trim(),
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim(),
        supplierEmail: supplierEmail.trim(),
        supplierAddress: supplierAddress.trim(),
        purchaseDate,
        items: validItems,
        totalAmount: newTotalAmount,
        paidAmount: calculatedPaid,
        paymentMode: calculatedPaid > 0 ? paymentMode : 'Pending',
        paymentHistory: [],
        notes: purchaseNotes.trim()
      }, { requestId: requestId.current });
      toast.success(`Purchase recorded from ${supplierName} (₹${newTotalAmount.toLocaleString('en-IN')})`);
      setIsNewModalOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Purchase could not be saved.');
    } finally { submitting.current=false; setBusy(false); }
  };

  // Open Edit Modal
  const handleOpenEditModal = (p: Purchase) => {
    setActivePurchase(p);
    setEditSupplierName(p.supplierName);
    setEditSupplierPhone(p.supplierPhone);
    setEditSupplierEmail(p.supplierEmail || '');
    setEditSupplierAddress(p.supplierAddress || '');
    setEditInvoiceNumber(p.invoiceNumber);
    setEditPurchaseDate(p.purchaseDate);
    setEditItems(p.items.map(i => ({ ...i })));
    setEditNotes(p.notes || '');
    setIsEditModalOpen(true);
  };

  const handleEditItemChange = (index: number, field: 'productName' | 'quantity' | 'rate', value: string | number) => {
    setEditItems(prev => {
      const updated = [...prev];
      const item = { ...updated[index] };
      if (field === 'productName') {
        item.productName = String(value); delete item.inventoryItemId; delete item.unit;
      } else if (field === 'quantity') {
        item.quantity = Math.max(0, Number(value) || 0);
        item.amount = item.quantity * item.rate;
      } else if (field === 'rate') {
        item.rate = Math.max(0, Number(value) || 0);
        item.amount = item.quantity * item.rate;
      }
      updated[index] = item;
      return updated;
    });
  };

  const handleAddEditItemRow = () => {
    setEditItems(prev => [
      ...prev,
      { id: `edit-item-${Date.now()}`, productName: '', quantity: 1, rate: 0, amount: 0 }
    ]);
  };

  const handleRemoveEditItemRow = (index: number) => {
    if (editItems.length === 1) {
      toast.error('At least one product item is required.');
      return;
    }
    setEditItems(prev => prev.filter((_, i) => i !== index));
  };

  const editTotalAmount = useMemo(() => {
    return Number(editItems.filter(item=>item.productName.trim() && item.quantity>0 && item.rate>0).reduce((sum,item)=>sum+Math.round((item.quantity*item.rate+Number.EPSILON)*100)/100,0).toFixed(2));
  }, [editItems]);

  const handleSaveEditPurchase = async () => {
    if (!activePurchase) return;
    if (!editSupplierName.trim()) {
      toast.error('Please enter the supplier name.');
      return;
    }
    const validItems = editItems.filter(i => i.productName.trim() && i.quantity > 0 && i.rate > 0);
    if (validItems.length === 0) {
      toast.error('Please enter at least one product with name and rate.');
      return;
    }

    if(submitting.current)return; submitting.current=true; setBusy(true);
    try {
      await updatePurchase(activePurchase.id, {
        supplierName: editSupplierName.trim(),
        supplierPhone: editSupplierPhone.trim(),
        supplierEmail: editSupplierEmail.trim(),
        supplierAddress: editSupplierAddress.trim(),
        invoiceNumber: editInvoiceNumber.trim(),
        purchaseDate: editPurchaseDate,
        items: validItems,
        totalAmount: editTotalAmount,
        notes: editNotes.trim()
      }, {requestId:requestId.current,expectedVersion:activePurchase.stockVersion});

      toast.success('Purchase updated successfully.');
      setIsEditModalOpen(false);
      setActivePurchase(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Purchase could not be saved.');
    } finally { submitting.current=false; setBusy(false); }
  };

  // Open Record Payment Modal with full or partial choice
  const handleOpenPaymentModal = (p: Purchase, initialType: 'full' | 'partial' = 'full') => {
    setActivePurchase(p);
    setPaymentType(initialType);
    if (initialType === 'full') {
      setPaymentAmountInput(p.balanceAmount);
    } else {
      // Partial payment default
      setPaymentAmountInput(Math.min(p.balanceAmount, Math.round(p.balanceAmount / 2) || 1000));
    }
    setPaymentMethodInput(p.paymentMode && p.paymentMode !== 'Pending' ? p.paymentMode : 'UPI');
    setPaymentNotesInput('');
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = async () => {
    if (!activePurchase) return;
    if (paymentAmountInput <= 0) {
      toast.error('Please enter a payment amount greater than ₹0.');
      return;
    }
    if (paymentAmountInput > activePurchase.balanceAmount) {
      toast.error(`Payment amount cannot exceed remaining balance of ₹${activePurchase.balanceAmount.toLocaleString('en-IN')}`);
      return;
    }

    if(submitting.current)return; submitting.current=true; setBusy(true);
    try {
      await recordPayment(
        activePurchase.id, 
        paymentAmountInput, 
        paymentMethodInput, 
        paymentNotesInput.trim(),
        {requestId:requestId.current,expectedVersion:activePurchase.stockVersion}
      );

      const remainingAfterPayment = activePurchase.balanceAmount - paymentAmountInput;

      if (remainingAfterPayment === 0) {
        toast.success(`Full payment of ₹${paymentAmountInput.toLocaleString('en-IN')} recorded! Invoice ${activePurchase.invoiceNumber} is now fully PAID.`);
      } else {
        toast.success(`Partial payment of ₹${paymentAmountInput.toLocaleString('en-IN')} recorded. Remaining pending balance: ₹${remainingAfterPayment.toLocaleString('en-IN')}`);
      }

      setIsPaymentModalOpen(false);
      setActivePurchase(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Purchase could not be saved.');
    } finally { submitting.current=false; setBusy(false); }
  };

  // Open View Modal
  const handleOpenViewModal = (p: Purchase) => {
    setActivePurchase(p);
    setIsViewModalOpen(true);
  };

  // Cancel an unpaid purchase and reverse its received stock atomically.
  const handleDeletePurchase = async (p: Purchase) => {
    if (window.confirm(`Cancel purchase ${p.invoiceNumber} from ${p.supplierName}? Its received products will be removed from available inventory. This requires enough unopened stock and no recorded payment.`)) {
      try {
        await deletePurchase(p.id,{expectedVersion:p.stockVersion});
        toast.success(`Purchase ${p.invoiceNumber} cancelled. Inventory updated.`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Purchase could not be cancelled.');
      }
    }
  };

  const getStatusBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'Paid':
        return (
          <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 font-bold hover:bg-emerald-100 text-[11px] gap-1">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Paid
          </Badge>
        );
      case 'Partially Paid':
        return (
          <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 font-bold hover:bg-amber-100 text-[11px] gap-1">
            <Clock className="h-3 w-3 text-amber-600" /> Partially Paid
          </Badge>
        );
      case 'Pending':
        return (
          <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 font-bold hover:bg-rose-100 text-[11px] gap-1">
            <AlertCircle className="h-3 w-3 text-rose-600" /> Pending
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {purchases.some(p=>p.stockReviewRequired) && <div className="rounded border border-amber-500 p-3 space-y-3"><p>Historical purchase receipts need review before further payments.</p>{purchases.filter(p=>p.stockReviewRequired).map(p=><HistoricalPurchaseReview key={p.id} purchase={p}/>)}</div>}
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <ShoppingBag className="h-6 w-6" />
            </span>
            <span>Purchase Management</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Record supplier orders, track incoming salon supplies & monitor payment balances
          </p>
        </div>

        <Button
          onClick={handleOpenNewModal}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm shadow-md gap-1.5 h-10 px-4 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Record New Purchase</span>
        </Button>
      </div>

      {/* 4 Metric KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Total Purchases */}
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-sm">
          <CardHeader className="p-3 sm:p-4 pb-1.5 sm:pb-2 flex flex-row items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Total Purchases</span>
            <span className="p-1 sm:p-1.5 rounded-lg bg-blue-500/10 text-blue-500 shrink-0">
              <ShoppingBag className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0">
            <div className="text-base sm:text-2xl font-black text-foreground truncate">
              ₹{metrics.totalPurchasesAmount.toLocaleString('en-IN')}
            </div>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 font-medium truncate">
              {metrics.count} {metrics.count === 1 ? 'order' : 'orders'} in period
            </p>
          </CardContent>
        </Card>

        {/* Amount Paid */}
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-sm">
          <CardHeader className="p-3 sm:p-4 pb-1.5 sm:pb-2 flex flex-row items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Amount Paid</span>
            <span className="p-1 sm:p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0">
            <div className="text-base sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 truncate">
              ₹{metrics.totalPaidAmount.toLocaleString('en-IN')}
            </div>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 font-medium truncate">
              Cleared to suppliers
            </p>
          </CardContent>
        </Card>

        {/* Pending Balance */}
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-sm">
          <CardHeader className="p-3 sm:p-4 pb-1.5 sm:pb-2 flex flex-row items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Pending Amount</span>
            <span className="p-1 sm:p-1.5 rounded-lg bg-rose-500/10 text-rose-500 shrink-0">
              <AlertCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0">
            <div className="text-base sm:text-2xl font-black text-rose-600 dark:text-rose-400 truncate">
              ₹{metrics.totalPendingAmount.toLocaleString('en-IN')}
            </div>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 font-medium truncate">
              Outstanding balance
            </p>
          </CardContent>
        </Card>

        {/* Active Suppliers */}
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-sm">
          <CardHeader className="p-3 sm:p-4 pb-1.5 sm:pb-2 flex flex-row items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Active Suppliers</span>
            <span className="p-1 sm:p-1.5 rounded-lg bg-purple-500/10 text-purple-500 shrink-0">
              <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0">
            <div className="text-base sm:text-2xl font-black text-foreground truncate">
              {metrics.uniqueSuppliers}
            </div>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 font-medium truncate">
              Vendors partnered
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter & Search Toolbar */}
      <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-sm p-3.5 sm:p-4">
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 sm:gap-4">
          {/* Search bar */}
          <div className="relative flex-1 w-full lg:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by supplier, invoice #, product, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')} 
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Month & Year Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 shrink-0">
              <Calendar className="h-4 w-4 text-amber-500" />
              <span className="text-xs font-bold text-foreground">Period:</span>
            </div>

            {/* Month */}
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="h-9 w-28 sm:w-36 text-xs font-medium">
                <SelectValue placeholder="Month" />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map(m => (
                  <SelectItem key={m.value} value={m.value} className="text-xs">
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Year */}
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="h-9 w-20 sm:w-24 text-xs font-medium">
                <SelectValue placeholder="Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Years</SelectItem>
                <SelectItem value="2026" className="text-xs">2026</SelectItem>
                <SelectItem value="2025" className="text-xs">2025</SelectItem>
                <SelectItem value="2024" className="text-xs">2024</SelectItem>
              </SelectContent>
            </Select>

            {(selectedMonth !== 'all' || selectedYear !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedMonth('all');
                  setSelectedYear('all');
                }}
                className="text-xs h-9 px-2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Reset Dates
              </Button>
            )}
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-2 pt-3 border-t mt-3 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
          <span className="text-xs font-semibold text-muted-foreground mr-1 flex items-center gap-1 shrink-0">
            <Filter className="h-3 w-3" /> Status:
          </span>

          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 sm:py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-muted/50 text-muted-foreground hover:bg-muted'
            }`}
          >
            All ({statusCounts.all})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('Paid')}
            className={`px-3 py-1.5 sm:py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
              statusFilter === 'Paid'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
            }`}
          >
            Paid ({statusCounts.paid})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('Partially Paid')}
            className={`px-3 py-1.5 sm:py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
              statusFilter === 'Partially Paid'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
            }`}
          >
            Partially Paid ({statusCounts.partial})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('Pending')}
            className={`px-3 py-1.5 sm:py-1 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer ${
              statusFilter === 'Pending'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
            }`}
          >
            Pending ({statusCounts.pending})
          </button>
        </div>
      </Card>

      {/* Purchases Data Table */}
      <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
        <CardHeader className="p-4 pb-3 flex flex-row items-center justify-between border-b">
          <div>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Receipt className="h-4 w-4 text-amber-500" />
              <span>Purchase History Records</span>
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Click on any pending purchase record to record a full or partial payment. Showing {filteredPurchases.length} records.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredPurchases.length > 0 ? (
            <>
              {/* Compact cards for phone and tablet layouts */}
              <div className="block xl:hidden p-2.5 sm:p-3 grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 sm:gap-3">
                {filteredPurchases.map((purchase) => {
                  const itemsSummary = (purchase.items || [])
                    .map(item => `${item.productName} (x${item.quantity})`)
                    .join(', ');

                  const isPendingOrPartial = purchase.balanceAmount > 0;

                  return (
                    <div
                      key={`mobile-${purchase.id}`}
                      onClick={() => {
                        if (isPendingOrPartial) {
                          handleOpenPaymentModal(purchase);
                        } else {
                          handleOpenViewModal(purchase);
                        }
                      }}
                      className={`p-2.5 sm:p-3.5 rounded-xl border-2 transition-all cursor-pointer space-y-2 sm:space-y-3 shadow-xs flex flex-col justify-between ${
                        isPendingOrPartial 
                          ? 'border-amber-300 dark:border-amber-700/60 bg-amber-500/[0.03] hover:border-amber-400' 
                          : 'border-slate-300 dark:border-slate-700 bg-card hover:border-slate-400'
                      }`}
                    >
                      <div className="space-y-2">
                        {/* Top Bar: Invoice # + Date + Status */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <FileText className={`h-3.5 w-3.5 shrink-0 ${isPendingOrPartial ? 'text-amber-500' : 'text-emerald-500'}`} />
                            <span className="font-extrabold text-xs sm:text-sm text-foreground truncate">
                              {purchase.invoiceNumber}
                            </span>
                            <span className="text-[10px] sm:text-[11px] text-muted-foreground whitespace-nowrap">
                              • {format(new Date(purchase.purchaseDate), 'dd MMM')}
                            </span>
                          </div>
                          <div className="shrink-0 scale-90 sm:scale-100 origin-right">
                            {getStatusBadge(purchase.paymentStatus)}
                          </div>
                        </div>

                        {/* Supplier & Contact Row */}
                        <div className="flex items-start justify-between gap-1.5 pt-1 border-t border-border/60">
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-xs sm:text-sm text-foreground truncate">
                              {purchase.supplierName}
                            </div>
                            {purchase.supplierPhone && (
                              <a 
                                href={`tel:${purchase.supplierPhone}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-[10px] sm:text-[11px] text-muted-foreground hover:text-primary flex items-center gap-1 mt-0.5 inline-flex"
                              >
                                <Phone className="h-2.5 w-2.5 text-amber-500" />
                                <span>{purchase.supplierPhone}</span>
                              </a>
                            )}
                          </div>

                          {/* Items count badge */}
                          <Badge variant="outline" className="text-[9px] sm:text-[10px] px-1.5 py-0.5 font-semibold bg-muted/60 text-muted-foreground shrink-0">
                            <ShoppingBag className="h-2.5 w-2.5 mr-0.5" />
                            {purchase.items.length} {purchase.items.length === 1 ? 'item' : 'items'}
                          </Badge>
                        </div>

                        {/* Items preview snippet */}
                        {itemsSummary && (
                          <p className="text-[10px] sm:text-[11px] text-muted-foreground line-clamp-1 italic bg-muted/30 px-1.5 py-0.5 rounded">
                            {itemsSummary}
                          </p>
                        )}

                        {/* Financial 3-column breakdown */}
                        <div className="grid grid-cols-3 gap-1 sm:gap-2 bg-muted/40 dark:bg-muted/20 p-1.5 sm:p-2.5 rounded-lg text-center">
                          <div>
                            <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold">Total</div>
                            <div className="text-[11px] sm:text-sm font-extrabold text-foreground truncate">
                              ₹{purchase.totalAmount.toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold">Paid</div>
                            <div className="text-[11px] sm:text-sm font-extrabold text-emerald-600 dark:text-emerald-400 truncate">
                              ₹{purchase.paidAmount.toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold">Balance</div>
                            <div className="text-[11px] sm:text-sm font-extrabold text-rose-600 dark:text-rose-400 truncate">
                              {purchase.balanceAmount > 0 ? `₹${purchase.balanceAmount.toLocaleString('en-IN')}` : '₹0'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons Row */}
                      <div className="flex items-center gap-1.5 pt-1.5 border-t border-border/60" onClick={(e) => e.stopPropagation()}>
                        {purchase.balanceAmount > 0 && (
                          <Button
                            variant="default"
                            size="sm"
                            className="flex-1 h-8 sm:h-9 min-h-[36px] sm:min-h-[44px] text-[11px] sm:text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenPaymentModal(purchase);
                            }}
                          >
                            <DollarSign className="h-3 w-3 sm:h-3.5 sm:w-3.5 mr-0.5" /> Pay
                          </Button>
                        )}

                        <div className={`flex items-center gap-1 ${purchase.balanceAmount > 0 ? '' : 'w-full justify-end'}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 sm:h-9 min-h-[36px] sm:min-h-[44px] px-2 sm:px-2.5 text-[10px] sm:text-xs font-semibold gap-1 text-foreground hover:bg-muted cursor-pointer"
                            title="View Invoice"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenViewModal(purchase);
                            }}
                          >
                            <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            <span className="text-[10px] sm:text-[11px]">View</span>
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 sm:h-9 min-h-[36px] sm:min-h-[44px] px-2 sm:px-2.5 text-[10px] sm:text-xs font-semibold gap-1 text-foreground hover:bg-muted cursor-pointer"
                            title="Edit Purchase"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditModal(purchase);
                            }}
                          >
                            <Pencil className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            <span className="text-[10px] sm:text-[11px]">Edit</span>
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 sm:h-9 min-h-[36px] sm:min-h-[44px] px-2 sm:px-2.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            title={purchase.paidAmount > 0 ? 'Reconcile payments before cancelling this purchase' : 'Cancel purchase and reverse available stock'}
                            disabled={purchase.paidAmount > 0 || purchase.stockReviewRequired}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeletePurchase(purchase);
                            }}
                          >
                            <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Compact desktop table — all columns fit without horizontal scrolling */}
              <div className="hidden xl:block overflow-hidden">
                <table className="w-full table-fixed text-[11px] xl:text-xs text-left">
                  <colgroup>
                    <col className="w-[14%]" />
                    <col className="w-[17%]" />
                    <col className="w-[23%]" />
                    <col className="w-[17%]" />
                    <col className="w-[13%]" />
                    <col className="w-[16%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b bg-muted/40 text-foreground font-bold">
                      <th className="py-2.5 px-2.5">Invoice / Date</th>
                      <th className="py-2.5 px-2.5">Supplier</th>
                      <th className="py-2.5 px-2.5">Products</th>
                      <th className="py-2.5 px-2.5 text-right">Amount Summary</th>
                      <th className="py-2.5 px-2.5 text-center">Status</th>
                      <th className="py-2.5 px-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredPurchases.map((purchase) => {
                      const itemsSummary = (purchase.items || [])
                        .map(item => `${item.productName} (x${item.quantity})`)
                        .join(', ');

                      const isPendingOrPartial = purchase.balanceAmount > 0;

                      return (
                        <tr 
                          key={purchase.id} 
                          onClick={() => {
                            if (isPendingOrPartial) {
                              handleOpenPaymentModal(purchase);
                            } else {
                              handleOpenViewModal(purchase);
                            }
                          }}
                          className={`transition-colors cursor-pointer ${
                            isPendingOrPartial 
                              ? 'hover:bg-amber-50/60 dark:hover:bg-amber-950/30' 
                              : 'hover:bg-muted/40'
                          }`}
                          title={isPendingOrPartial ? "Click to record full or partial payment" : "Click to view invoice"}
                        >
                          {/* Invoice and date */}
                          <td className="py-2.5 px-2.5 text-foreground">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className={`h-3.5 w-3.5 shrink-0 ${isPendingOrPartial ? 'text-amber-500' : 'text-emerald-500'}`} />
                              <span className="font-extrabold truncate" title={purchase.invoiceNumber}>{purchase.invoiceNumber}</span>
                            </div>
                            <div className="mt-0.5 pl-5 text-[10px] text-muted-foreground whitespace-nowrap">
                              {format(new Date(purchase.purchaseDate), 'dd MMM yyyy')}
                            </div>
                          </td>

                          {/* Supplier */}
                          <td className="py-2.5 px-2.5 min-w-0">
                            <div className="font-bold text-foreground truncate">{purchase.supplierName}</div>
                            {purchase.supplierPhone && (
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                <Phone className="h-2.5 w-2.5" />
                                <span>{purchase.supplierPhone}</span>
                              </div>
                            )}
                          </td>

                          {/* Products */}
                          <td className="py-2.5 px-2.5 min-w-0">
                            <div className="truncate text-muted-foreground font-medium" title={itemsSummary}>
                              {itemsSummary || 'Salon Materials'}
                            </div>
                            <div className="text-[10px] text-muted-foreground font-semibold">
                              {purchase.items.length} {purchase.items.length === 1 ? 'item' : 'items'}
                            </div>
                          </td>

                          {/* Total, paid and balance in one compact cell */}
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            <div className="font-extrabold text-foreground">₹{purchase.totalAmount.toLocaleString('en-IN')}</div>
                            <div className="mt-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              Paid ₹{purchase.paidAmount.toLocaleString('en-IN')}
                            </div>
                            <div className={`text-[10px] font-bold ${purchase.balanceAmount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground'}`}>
                              Due ₹{purchase.balanceAmount.toLocaleString('en-IN')}
                            </div>
                          </td>

                          {/* Payment Status */}
                          <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                            {getStatusBadge(purchase.paymentStatus)}
                          </td>

                          {/* Actions */}
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-0.5 xl:gap-1">
                              {/* Pay button if balance > 0 */}
                              {purchase.balanceAmount > 0 && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  className="h-7 text-[10px] xl:text-[11px] px-1.5 xl:px-2 font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenPaymentModal(purchase);
                                  }}
                                >
                                  <DollarSign className="h-3 w-3 mr-0.5" /> Pay
                                </Button>
                              )}

                              {/* View / Invoice */}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                title="View Invoice"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenViewModal(purchase);
                                }}
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>

                              {/* Edit */}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                title="Edit Purchase"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditModal(purchase);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>

                              {/* Cancel unpaid purchase */}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                                title={purchase.paidAmount > 0 ? 'Reconcile payments before cancelling this purchase' : 'Cancel purchase and reverse available stock'}
                                disabled={purchase.paidAmount > 0 || purchase.stockReviewRequired}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeletePurchase(purchase);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 sm:p-12 text-center space-y-3">
              <ShoppingBag className="h-10 w-10 sm:h-12 sm:w-12 mx-auto text-muted-foreground/50" />
              <h3 className="text-sm sm:text-base font-bold text-foreground">No purchases found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No supplier purchases match your current filters. Try resetting the filters or record a new purchase.
              </p>
              <Button onClick={handleOpenNewModal} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs cursor-pointer">
                <Plus className="h-3.5 w-3.5 mr-1" /> Record New Purchase
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL 1: Record New Purchase Dialog */}
      <Dialog open={isNewModalOpen} onOpenChange={setIsNewModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-amber-500" />
              <span>Record New Purchase</span>
            </DialogTitle>
            <DialogDescription>
              Enter supplier details, purchased product line items, and payment details
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Supplier & Invoice Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border bg-muted/20">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">Supplier Name *</Label>
                <Input
                  placeholder="e.g. L'Oréal Professional India"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="h-8 text-xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">Invoice Number *</Label>
                <Input
                  placeholder="e.g. INV-2026-001"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="h-8 text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Phone</Label>
                <Input
                  placeholder="10-digit mobile number"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(formatIndianPhoneInput(e.target.value))}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Purchase Date</Label>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Email</Label>
                <Input
                  type="email"
                  placeholder="orders@supplier.com"
                  value={supplierEmail}
                  onChange={(e) => setSupplierEmail(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Address / Depot</Label>
                <Input
                  placeholder="Depot or city location"
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Product Items Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-amber-500" />
                  Product Line Items *
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddItemRow}
                  className="h-7 text-xs font-bold text-amber-600 dark:text-amber-400 border-amber-300 cursor-pointer"
                >
                  <Plus className="h-3 w-3 mr-1" /> Add Product
                </Button>
              </div>

              <div className="space-y-2 border rounded-lg p-2.5 bg-card">
                <div className="hidden sm:grid grid-cols-12 gap-2 px-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                  <div className="col-span-5">Product Name</div>
                  <div className="col-span-2 text-center">Quantity</div>
                  <div className="col-span-2 text-right">Purchase Cost</div>
                  <div className="col-span-2 text-right">Total</div>
                  <div className="col-span-1"><span className="sr-only">Actions</span></div>
                </div>
                {purchaseItems.map((item, index) => (
                  <div key={item.id} className="grid grid-cols-12 gap-2 items-center bg-muted/30 p-2 rounded-md">
                    {/* Product Name */}
                    <div className="col-span-12 sm:col-span-5">
                      <Input
                        placeholder="Product name / item"
                        value={item.productName}
                        readOnly={inventoryCatalog.some(catalogItem => catalogItem.id === item.id)}
                        onChange={(e) => handleItemChange(index, 'productName', e.target.value)}
                        className="h-8 text-xs font-medium"
                      />
                    </div>

                    {/* Quantity */}
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        type="number" step="any"
                        min="0"
                        placeholder="Qty"
                        value={item.quantity}
                        onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                        className="h-8 text-xs text-center font-semibold"
                      />
                    </div>

                    {/* Unit Rate */}
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        type="number" step="any"
                        min="0"
                        placeholder="Purchase cost ₹"
                        value={item.rate || ''}
                        onChange={(e) => handleItemChange(index, 'rate', e.target.value)}
                        className="h-8 text-xs text-right font-semibold"
                      />
                    </div>

                    {/* Calculated Amount */}
                    <div className="col-span-3 sm:col-span-2 text-right font-extrabold text-xs text-foreground">
                      ₹{item.amount.toLocaleString('en-IN')}
                    </div>

                    {/* Delete button */}
                    <div className="col-span-1 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveItemRow(index)}
                        className="text-muted-foreground hover:text-rose-600 transition-colors p-1 cursor-pointer"
                        title="Remove Item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Financial Summary & Payment on Creation */}
            <div className="border rounded-lg p-3 bg-muted/20 space-y-3">
              <div className="flex items-center justify-between font-bold text-sm text-foreground border-b pb-2">
                <span>Total Invoice Amount:</span>
                <span className="text-base font-black text-foreground">
                  ₹{newTotalAmount.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">Paid Amount (₹)</Label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setInitialPaidAmount(newTotalAmount)}
                        className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer"
                      >
                        Paid Full
                      </button>
                      <span className="text-muted-foreground text-[10px]">•</span>
                      <button
                        type="button"
                        onClick={() => setInitialPaidAmount(0)}
                        className="text-[10px] text-rose-600 font-bold hover:underline cursor-pointer"
                      >
                        Unpaid
                      </button>
                    </div>
                  </div>
                  <Input
                    type="number" step="any"
                    min="0"
                    max={newTotalAmount}
                    value={initialPaidAmount}
                    onChange={(e) => setInitialPaidAmount(Number(e.target.value))}
                    className="h-8 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">Payment Mode</Label>
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Payment Mode" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash" className="text-xs">Cash</SelectItem>
                      <SelectItem value="UPI" className="text-xs">UPI</SelectItem>
                      <SelectItem value="Card" className="text-xs">Card</SelectItem>
                      <SelectItem value="Bank Transfer" className="text-xs">Bank Transfer (NEFT/RTGS)</SelectItem>
                      <SelectItem value="Cheque" className="text-xs">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Balance Calculation Banner */}
              <div className="flex items-center justify-between pt-1 text-xs font-bold">
                <span className="text-muted-foreground">Remaining Balance Due:</span>
                <span className={`text-sm ${newTotalAmount - initialPaidAmount > 0 ? 'text-rose-600 dark:text-rose-400 font-black' : 'text-emerald-600 font-bold'}`}>
                  ₹{Math.max(0, newTotalAmount - initialPaidAmount).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Purchase Notes / Remarks</Label>
              <Input
                placeholder="Optional notes or batch details"
                value={purchaseNotes}
                onChange={(e) => setPurchaseNotes(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="mt-4">
            <Button variant="outline" size="sm" onClick={() => setIsNewModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy} onClick={handleSavePurchase} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer">
              Save Purchase Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Record Payment Dialog (Full Payment OR Partial Payment) */}
      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-emerald-500" />
                <DialogTitle className="text-base font-bold">Record Payment</DialogTitle>
              </div>
              {activePurchase && getStatusBadge(activePurchase.paymentStatus)}
            </div>
            <DialogDescription className="text-xs mt-1">
              Supplier: <strong className="text-foreground">{activePurchase?.supplierName}</strong> • Invoice: <strong className="text-foreground">{activePurchase?.invoiceNumber}</strong>
            </DialogDescription>
          </DialogHeader>

          {activePurchase && (() => {
            const currentTotal = activePurchase.totalAmount;
            const currentPaid = activePurchase.paidAmount;
            const currentBalance = activePurchase.balanceAmount;
            const safePayingAmount = Math.max(0, Math.min(currentBalance, Number(paymentAmountInput) || 0));
            const previewNewPaid = currentPaid + safePayingAmount;
            const previewNewBalance = Math.max(0, currentTotal - previewNewPaid);
            const previewNewStatus: PaymentStatus = previewNewBalance === 0 ? 'Paid' : 'Partially Paid';

            return (
              <div className="space-y-4 pt-1">
                {/* Full vs Partial Payment Selector Tabs */}
                <div className="grid grid-cols-2 gap-2 p-1.5 bg-muted/60 rounded-xl border">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentType('full');
                      setPaymentAmountInput(currentBalance);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentType === 'full'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Full Payment (₹{currentBalance.toLocaleString('en-IN')})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentType('partial');
                      if (paymentAmountInput >= currentBalance) {
                        setPaymentAmountInput(Math.round(currentBalance / 2) || 1000);
                      }
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentType === 'partial'
                        ? 'bg-amber-600 text-white shadow-md'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Clock className="h-4 w-4" />
                    <span>Partial Payment</span>
                  </button>
                </div>

                {/* Payment Amount Input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">
                      {paymentType === 'full' ? 'Full Payment Amount (₹)' : 'Enter Partial Amount (₹) *'}
                    </Label>
                    {paymentType === 'partial' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentType('full');
                          setPaymentAmountInput(currentBalance);
                        }}
                        className="text-[11px] text-emerald-600 font-bold hover:underline cursor-pointer"
                      >
                        Switch to Full (₹{currentBalance.toLocaleString('en-IN')})
                      </button>
                    )}
                  </div>

                  <Input
                    type="number" step="any"
                    min="1"
                    max={currentBalance}
                    disabled={paymentType === 'full'}
                    value={paymentAmountInput}
                    onChange={(e) => setPaymentAmountInput(Number(e.target.value))}
                    className="h-10 text-base font-extrabold text-foreground"
                  />

                  {/* Quick Shortcut Buttons for Partial Payment */}
                  {paymentType === 'partial' && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[10px] text-muted-foreground font-semibold">Quick Amounts:</span>
                      {[1000, 2000, 3000, 4000, 5000].filter(val => val < currentBalance).map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setPaymentAmountInput(val)}
                          className="px-2 py-0.5 text-[11px] rounded-md border bg-card hover:bg-muted font-bold text-foreground cursor-pointer shadow-xs"
                        >
                          ₹{val.toLocaleString('en-IN')}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPaymentAmountInput(Math.round(currentBalance / 2))}
                        className="px-2 py-0.5 text-[11px] rounded-md border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-bold border-amber-300 cursor-pointer shadow-xs"
                      >
                        50% (₹{Math.round(currentBalance / 2).toLocaleString('en-IN')})
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Real-Time Calculation & Status Impact Box */}
                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-2">
                  <div className="text-[11px] font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5 border-b pb-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    <span>Real-time Calculation Summary</span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Total Purchase Amount:</span>
                    <span className="font-extrabold text-foreground">₹{currentTotal.toLocaleString('en-IN')}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Amount Already Paid:</span>
                    <span className="font-semibold text-foreground">₹{currentPaid.toLocaleString('en-IN')}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <span>Payment Recording Now:</span>
                    <span className="text-sm font-black">+ ₹{safePayingAmount.toLocaleString('en-IN')}</span>
                  </div>

                  <div className="border-t pt-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-semibold">Updated Total Paid:</span>
                    <span className="font-black text-foreground">₹{previewNewPaid.toLocaleString('en-IN')}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs font-black">
                    <span className={previewNewBalance > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}>
                      Remaining Pending Balance:
                    </span>
                    <span className={`text-base ${previewNewBalance > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}`}>
                      ₹{previewNewBalance.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1.5 border-t text-[11px]">
                    <span className="text-muted-foreground font-medium">Updated Status:</span>
                    <span>{getStatusBadge(previewNewStatus)}</span>
                  </div>

                  {previewNewBalance > 0 ? (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium bg-amber-50/60 dark:bg-amber-950/30 p-2 rounded-lg border border-amber-200">
                      ℹ️ The balance of ₹{previewNewBalance.toLocaleString('en-IN')} will stay pending until you record further payments.
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium bg-emerald-50/60 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-200">
                      ✅ Full payment satisfied! This purchase will be marked as fully Paid with ₹0 balance.
                    </p>
                  )}
                </div>

                {/* Method & Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Payment Method</Label>
                    <Select value={paymentMethodInput} onValueChange={setPaymentMethodInput}>
                      <SelectTrigger className="h-8 text-xs font-medium">
                        <SelectValue placeholder="Method" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="UPI" className="text-xs">UPI / GPay / PhonePe</SelectItem>
                        <SelectItem value="Bank Transfer" className="text-xs">Bank Transfer (NEFT/RTGS)</SelectItem>
                        <SelectItem value="Cash" className="text-xs">Cash</SelectItem>
                        <SelectItem value="Card" className="text-xs">Card</SelectItem>
                        <SelectItem value="Cheque" className="text-xs">Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Reference / Notes</Label>
                    <Input
                      placeholder="e.g. UPI Ref / Cheque No"
                      value={paymentNotesInput}
                      onChange={(e) => setPaymentNotesInput(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <DialogFooter className="mt-4">
                  <Button variant="outline" size="sm" onClick={() => setIsPaymentModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button 
                    size="sm" 
                    disabled={busy} onClick={handleSavePayment}
                    className={`font-bold text-xs h-9 cursor-pointer ${
                      previewNewBalance === 0 
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white' 
                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    }`}
                  >
                    {previewNewBalance === 0 ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                        Confirm Full Payment (₹{safePayingAmount.toLocaleString('en-IN')})
                      </>
                    ) : (
                      <>
                        <Clock className="h-4 w-4 mr-1.5" />
                        Record Partial Payment (₹{safePayingAmount.toLocaleString('en-IN')})
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* MODAL 3: View Invoice Dialog */}
      <Dialog open={isViewModalOpen} onOpenChange={setIsViewModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader className="border-b pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-amber-500" />
                <DialogTitle className="text-base font-bold">Purchase Order Invoice</DialogTitle>
              </div>
              {activePurchase && getStatusBadge(activePurchase.paymentStatus)}
            </div>
          </DialogHeader>

          {activePurchase && (
            <div className="space-y-4 pt-2 text-xs">
              {/* Salon & Supplier Header */}
              <div className="grid grid-cols-2 gap-4 p-3 rounded-lg border bg-muted/20">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Billed To (Salon)</span>
                  <div className="font-extrabold text-foreground text-sm mt-0.5">ApplePai Salon & Spa</div>
                  <div className="text-muted-foreground">Koregaon Park, Pune, MH</div>
                  <div className="text-muted-foreground">+91 98765 43210</div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Supplier / Vendor</span>
                  <div className="font-extrabold text-foreground text-sm mt-0.5">{activePurchase.supplierName}</div>
                  {activePurchase.supplierPhone && <div>Phone: {activePurchase.supplierPhone}</div>}
                  {activePurchase.supplierEmail && <div>{activePurchase.supplierEmail}</div>}
                  {activePurchase.supplierAddress && <div className="text-muted-foreground">{activePurchase.supplierAddress}</div>}
                </div>
              </div>

              {/* Invoice Meta */}
              <div className="flex items-center justify-between p-2.5 rounded-lg border bg-card">
                <div>
                  <span className="text-muted-foreground">Invoice No:</span>{' '}
                  <strong className="text-foreground">{activePurchase.invoiceNumber}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Purchase Date:</span>{' '}
                  <strong className="text-foreground">{format(new Date(activePurchase.purchaseDate), 'dd MMMM yyyy')}</strong>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-muted/40 font-bold border-b text-foreground">
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Product Name</th>
                      <th className="py-2 px-3 text-center">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {activePurchase.items.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td className="py-2 px-3 text-muted-foreground">{idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-foreground">{item.productName}</td>
                        <td className="py-2 px-3 text-center">{item.quantity}</td>
                        <td className="py-2 px-3 text-right">₹{item.rate.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right font-bold text-foreground">₹{item.amount.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Totals */}
              <div className="p-3 rounded-lg border bg-muted/20 space-y-1.5 ml-auto max-w-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Invoice Amount:</span>
                  <span className="font-extrabold text-foreground">₹{activePurchase.totalAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Amount Paid:</span>
                  <span className="font-extrabold">₹{activePurchase.paidAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between border-t pt-1 font-black text-rose-600 dark:text-rose-400">
                  <span>Balance Outstanding:</span>
                  <span>₹{activePurchase.balanceAmount.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Direct Pay Action if balance > 0 */}
              {activePurchase.balanceAmount > 0 && (
                <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-amber-800 dark:text-amber-200">Outstanding Balance: ₹{activePurchase.balanceAmount.toLocaleString('en-IN')}</span>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">You can record full or partial payment for this invoice</p>
                  </div>
                  <Button
                    size="sm"
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                    onClick={() => {
                      setIsViewModalOpen(false);
                      handleOpenPaymentModal(activePurchase);
                    }}
                  >
                    <DollarSign className="h-3 w-3 mr-1" /> Record Payment
                  </Button>
                </div>
              )}

              {/* Payment History Log */}
              {activePurchase.paymentHistory && activePurchase.paymentHistory.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="font-bold text-foreground flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-amber-500" />
                    <span>Payment Transaction History</span>
                  </div>
                  <div className="border rounded-lg divide-y">
                    {activePurchase.paymentHistory.map((ph, idx) => (
                      <div key={ph.id || idx} className="p-2 flex items-center justify-between text-[11px]">
                        <div>
                          <strong className="text-foreground">₹{ph.amount.toLocaleString('en-IN')}</strong> via {ph.method}
                          {ph.notes && <span className="text-muted-foreground ml-1.5">({ph.notes})</span>}
                        </div>
                        <span className="text-muted-foreground font-medium">{ph.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="mt-4 flex sm:justify-between items-center">
            <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 text-xs">
              <Printer className="h-3.5 w-3.5" /> Print Invoice
            </Button>
            <Button size="sm" onClick={() => setIsViewModalOpen(false)} className="text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Edit Purchase Dialog */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="h-5 w-5 text-amber-500" />
                <DialogTitle className="text-base font-bold">Edit Purchase Record</DialogTitle>
              </div>
              {activePurchase && getStatusBadge(activePurchase.paymentStatus)}
            </div>
            <DialogDescription>
              Update supplier details, invoice number, line items, or manage payment balances
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border bg-muted/20">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">Supplier Name *</Label>
                <Input
                  value={editSupplierName}
                  onChange={(e) => setEditSupplierName(e.target.value)}
                  className="h-8 text-xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">Invoice Number *</Label>
                <Input
                  value={editInvoiceNumber}
                  onChange={(e) => setEditInvoiceNumber(e.target.value)}
                  className="h-8 text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Phone</Label>
                <Input
                  placeholder="10-digit mobile number"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={editSupplierPhone}
                  onChange={(e) => setEditSupplierPhone(formatIndianPhoneInput(e.target.value))}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Purchase Date</Label>
                <Input
                  type="date"
                  value={editPurchaseDate}
                  onChange={(e) => setEditPurchaseDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Email</Label>
                <Input
                  value={editSupplierEmail}
                  onChange={(e) => setEditSupplierEmail(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Supplier Address</Label>
                <Input
                  value={editSupplierAddress}
                  onChange={(e) => setEditSupplierAddress(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Line items edit */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-foreground">Products</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddEditItemRow}
                  className="h-7 text-xs font-bold text-amber-600 cursor-pointer"
                >
                  <Plus className="h-3 w-3 mr-1" /> Add Product
                </Button>
              </div>

              <div className="space-y-2 border rounded-lg p-2.5 bg-card">
                {editItems.map((item, index) => (
                  <div key={item.id || index} className="grid grid-cols-12 gap-2 items-center bg-muted/30 p-2 rounded-md">
                    <div className="col-span-12 sm:col-span-5">
                      <Input
                        value={item.productName}
                        onChange={(e) => handleEditItemChange(index, 'productName', e.target.value)}
                        className="h-8 text-xs font-medium"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        type="number" step="any"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleEditItemChange(index, 'quantity', e.target.value)}
                        className="h-8 text-xs text-center font-semibold"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        type="number" step="any"
                        min="0"
                        value={item.rate}
                        onChange={(e) => handleEditItemChange(index, 'rate', e.target.value)}
                        className="h-8 text-xs text-right font-semibold"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-2 text-right font-extrabold text-xs text-foreground">
                      ₹{item.amount.toLocaleString('en-IN')}
                    </div>
                    <div className="col-span-1 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveEditItemRow(index)}
                        className="text-muted-foreground hover:text-rose-600 transition-colors p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/20 font-bold text-sm">
              <span>Updated Total Amount:</span>
              <span className="text-base font-black text-foreground">
                ₹{editTotalAmount.toLocaleString('en-IN')}
              </span>
            </div>

            {/* Payment & Balance Status in Edit Modal */}
            {activePurchase && (
              <div className="border rounded-xl p-3 bg-muted/20 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <CreditCard className="h-4 w-4 text-amber-500" />
                    <span className="text-xs font-bold text-foreground">Payment & Balance Tracking</span>
                  </div>
                  {getStatusBadge(activePurchase.paymentStatus)}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center p-2 rounded-lg bg-card border text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground">Total Cost</span>
                    <div className="font-extrabold text-foreground">₹{activePurchase.totalAmount.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">Amount Paid</span>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">₹{activePurchase.paidAmount.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">Pending Balance</span>
                    <div className={`font-black ${activePurchase.balanceAmount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}`}>
                      ₹{activePurchase.balanceAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {activePurchase.balanceAmount > 0 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 border-t">
                    <span className="text-[11px] text-muted-foreground font-medium">
                      Outstanding: <strong className="text-rose-600 dark:text-rose-400">₹{activePurchase.balanceAmount.toLocaleString('en-IN')}</strong>
                    </span>
                    <div className="flex items-center gap-1.5 w-full sm:w-auto">
                      <Button
                        type="button"
                        size="sm"
                        className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex-1 sm:flex-initial cursor-pointer"
                        onClick={() => {
                          setIsEditModalOpen(false);
                          handleOpenPaymentModal(activePurchase, 'full');
                        }}
                      >
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Pay Full (₹{activePurchase.balanceAmount.toLocaleString('en-IN')})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs h-8 border-amber-300 text-amber-700 dark:text-amber-300 font-bold bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 flex-1 sm:flex-initial cursor-pointer"
                        onClick={() => {
                          setIsEditModalOpen(false);
                          handleOpenPaymentModal(activePurchase, 'partial');
                        }}
                      >
                        <Clock className="h-3 w-3 mr-1" /> Partial Payment
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Notes / Remarks</Label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="mt-4">
            <Button variant="outline" size="sm" onClick={() => setIsEditModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy} onClick={handleSaveEditPurchase} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer">
              Update Purchase
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
