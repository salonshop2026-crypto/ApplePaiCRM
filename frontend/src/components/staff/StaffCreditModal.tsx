import { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Coins,
  HandCoins,
  PlusCircle,
  CheckCircle2,
  Trash2,
  History,
  Calendar,
  AlertCircle,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldAlert,
  Wallet
} from 'lucide-react';
import { Employee, StaffCreditTransaction, useStaff } from '@/contexts/StaffContext';
import { format } from 'date-fns';

interface StaffCreditModalProps {
  staff: Employee | null;
  isOpen: boolean;
  onClose: () => void;
}

const formatCurrency = (val: number) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(val || 0);
};

export default function StaffCreditModal({ staff, isOpen, onClose }: StaffCreditModalProps) {
  const { addStaffCredit, settleStaffCredit, removeStaffCredit } = useStaff();
  const [activeTab, setActiveTab] = useState<'add' | 'settle' | 'remove' | 'history'>('add');

  // Form states
  // 1. Add Credit Form
  const [addAmount, setAddAmount] = useState<string>('');
  const [addDate, setAddDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [addMode, setAddMode] = useState<StaffCreditTransaction['paymentMode']>('cash');
  const [addNotes, setAddNotes] = useState<string>('');

  // 2. Settle Credit Form
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleDate, setSettleDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [settleMode, setSettleMode] = useState<StaffCreditTransaction['paymentMode']>('salary_deduction');
  const [settleNotes, setSettleNotes] = useState<string>('');

  // 3. Remove Credit Form
  const [removeReason, setRemoveReason] = useState<string>('');
  const [removeConfirmChecked, setRemoveConfirmChecked] = useState<boolean>(false);

  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  // Status message
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNotification(null);
      setAddAmount('');
      setAddNotes('');
      setAddDate(format(new Date(), 'yyyy-MM-dd'));
      setSettleAmount('');
      setSettleNotes('');
      setSettleDate(format(new Date(), 'yyyy-MM-dd'));
      setRemoveReason('');
      setRemoveConfirmChecked(false);
      setActiveTab('add');
    }
  }, [isOpen, staff?.id]);

  if (!staff) return null;

  const currentBalance = staff.credits || 0;
  const historyList = staff.creditHistory || [];

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true; setIsSaving(true);
    try {
    const parsed = parseFloat(addAmount);
    if (isNaN(parsed) || parsed <= 0) {
      setNotification({ type: 'error', message: 'Please enter a valid loan/credit amount greater than 0.' });
      return;
    }
    await addStaffCredit(staff.id, parsed, {
      notes: addNotes.trim() || 'Internal loan/advance granted by Admin',
      paymentMode: addMode,
      date: new Date(addDate).toISOString(),
      recordedBy: 'Admin'
    });
    setNotification({
      type: 'success',
      message: `Successfully granted loan of ${formatCurrency(parsed)} to ${staff.name}.`
    });
    setAddAmount('');
    setAddNotes('');
    } catch (error) { setNotification({type: 'error', message: error instanceof Error ? error.message : 'Staff credit was not confirmed.'}); } finally { saving.current = false; setIsSaving(false); }
  };

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true; setIsSaving(true);
    try {
    const parsed = parseFloat(settleAmount);
    if (isNaN(parsed) || parsed <= 0) {
      setNotification({ type: 'error', message: 'Please enter a valid repayment amount.' });
      return;
    }
    if (parsed > currentBalance) {
      setNotification({
        type: 'error',
        message: `Settlement amount cannot exceed current outstanding balance (${formatCurrency(currentBalance)}).`
      });
      return;
    }
    await settleStaffCredit(staff.id, parsed, {
      notes: settleNotes.trim() || 'Repayment/Salary deduction',
      paymentMode: settleMode,
      date: new Date(settleDate).toISOString(),
      recordedBy: 'Admin'
    });
    setNotification({
      type: 'success',
      message: `Successfully recorded repayment of ${formatCurrency(parsed)} for ${staff.name}.`
    });
    setSettleAmount('');
    setSettleNotes('');
    } catch (error) { setNotification({type: 'error', message: error instanceof Error ? error.message : 'Staff credit was not confirmed.'}); } finally { saving.current = false; setIsSaving(false); }
  };

  const handleRemoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true; setIsSaving(true);
    try {
    if (!removeReason.trim()) {
      setNotification({ type: 'error', message: 'Please provide a mandatory reason for clearing/waiving this loan.' });
      return;
    }
    const clearedAmt = currentBalance;
    await removeStaffCredit(staff.id, {
      reason: removeReason.trim(),
      recordedBy: 'Admin'
    });
    setNotification({
      type: 'success',
      message: `Successfully cleared loan balance of ${formatCurrency(clearedAmt)} for ${staff.name}.`
    });
    setRemoveReason('');
    setRemoveConfirmChecked(false);
    } catch (error) { setNotification({type: 'error', message: error instanceof Error ? error.message : 'Staff credit was not confirmed.'}); } finally { saving.current = false; setIsSaving(false); }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-[700px] max-h-[92vh] overflow-y-auto p-0 gap-0 border-border/70 shadow-2xl">
        {/* Modal Header */}
        <div className="p-4 sm:p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-10 -mt-10 w-44 h-44 rounded-full bg-amber-500/10 blur-2xl pointer-events-none" />
          <DialogHeader className="space-y-1 relative z-10 text-left">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Coins className="h-5 w-5" />
                </span>
                <div>
                  <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
                    Staff Credit & Loan Management
                  </DialogTitle>
                  <DialogDescription className="text-slate-300 text-[11px] sm:text-xs">
                    Admin advance disbursal, salary deductions, and loan balance reconciliation.
                  </DialogDescription>
                </div>
              </div>
            </div>

            {/* Staff Card Banner */}
            <div className="mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10 sm:h-12 sm:w-12 border-2 border-amber-400/40 shadow-sm shrink-0">
                  <AvatarImage src={staff.photo} alt={staff.name} />
                  <AvatarFallback className="bg-slate-800 text-white font-bold">
                    {staff.name.split(' ').map(n => n[0]).join('')}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm sm:text-base text-white truncate">{staff.name}</span>
                    {staff.userName && (
                      <Badge variant="secondary" className="bg-white/15 text-white text-[10px] py-0 px-1.5 font-mono">
                        @{staff.userName}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-slate-300 flex items-center gap-2 mt-0.5">
                    <span>{staff.role}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Building2 className="h-3 w-3 opacity-70" />
                      Shop #{staff.shopId || 1}
                    </span>
                  </div>
                </div>
              </div>

              {/* Outstanding Loan Balance Box */}
              <div className="bg-white/10 backdrop-blur-md rounded-xl p-3 border border-white/15 w-full sm:w-auto sm:min-w-[190px] text-left sm:text-right">
                <div className="text-[11px] font-medium uppercase tracking-wider text-amber-300 flex items-center sm:justify-end gap-1">
                  <Wallet className="h-3 w-3" />
                  Loan Balance (Credits)
                </div>
                <div className="text-xl sm:text-2xl font-black text-amber-400 mt-0.5 font-mono">
                  {formatCurrency(currentBalance)}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  {currentBalance > 0 ? (
                    <span className="text-amber-200">Active Advance Due</span>
                  ) : (
                    <span className="text-emerald-300">All Accounts Clear</span>
                  )}
                </div>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Notification Alert Banner */}
        {notification && (
          <div className={`px-4 sm:px-6 py-2 sm:py-2.5 text-xs font-medium flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border-b border-emerald-200 dark:border-emerald-800'
              : 'bg-destructive/10 text-destructive border-b border-destructive/20'
          }`}>
            <div className="flex items-center gap-2">
              {notification.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{notification.message}</span>
            </div>
            <button
              onClick={() => setNotification(null)}
              className="opacity-70 hover:opacity-100 text-xs font-bold shrink-0 ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Tab Selection */}
        <div className="p-4 sm:p-6">
          <Tabs value={activeTab} onValueChange={(val: typeof activeTab) => setActiveTab(val)} className="w-full">
            <TabsList className="grid grid-cols-4 w-full h-auto sm:h-11 bg-muted/70 p-1 mb-4 sm:mb-5">
              <TabsTrigger value="add" className="text-[10px] sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-0 px-1 sm:px-3 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <PlusCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span className="truncate">Add Loan</span>
              </TabsTrigger>
              <TabsTrigger value="settle" className="text-[10px] sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-0 px-1 sm:px-3 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">Settle</span>
              </TabsTrigger>
              <TabsTrigger value="remove" className="text-[10px] sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-0 px-1 sm:px-3 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <Trash2 className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                <span className="truncate">Remove</span>
              </TabsTrigger>
              <TabsTrigger value="history" className="text-[10px] sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 sm:py-0 px-1 sm:px-3 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <History className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                <span className="truncate">Ledger ({historyList.length})</span>
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: ADD LOAN / ADVANCE */}
            <TabsContent value="add" className="space-y-4 focus-visible:outline-none">
              <form onSubmit={handleAddSubmit} className="space-y-4">
                <div className="p-3 bg-amber-500/10 rounded-lg border border-amber-500/20 text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                  <HandCoins className="h-4 w-4 mt-0.5 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-semibold">Grant Internal Loan / Advance:</span> Add credit to {staff.name}'s balance. This will increase their outstanding loan by the specified amount.
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="addAmount" className="text-xs font-semibold">
                      Loan Amount (₹) <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold">
                        ₹
                      </span>
                      <Input
                        id="addAmount"
                        type="number"
                        min="1"
                        step="any"
                        placeholder="e.g. 5000"
                        className="pl-8 font-mono text-base font-bold"
                        value={addAmount}
                        onChange={(e) => setAddAmount(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="addDate" className="text-xs font-semibold">
                      Disbursal Date
                    </Label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="addDate"
                        type="date"
                        className="pl-9"
                        value={addDate}
                        onChange={(e) => setAddDate(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Quick Loan Presets</Label>
                  <div className="flex flex-wrap gap-2">
                    {[1000, 2000, 5000, 10000, 20000].map((amt) => (
                      <Button
                        key={amt}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs h-7 px-2.5 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-300"
                        onClick={() => setAddAmount(String(amt))}
                      >
                        +₹{amt.toLocaleString('en-IN')}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Disbursal Mode</Label>
                    <Select value={addMode} onValueChange={(val: NonNullable<StaffCreditTransaction['paymentMode']>) => setAddMode(val)}>
                      <SelectTrigger className="w-full text-xs">
                        <SelectValue placeholder="Select mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">Direct Cash</SelectItem>
                        <SelectItem value="bank_transfer">Bank Transfer (NEFT/IMPS)</SelectItem>
                        <SelectItem value="upi">UPI / Online</SelectItem>
                        <SelectItem value="other">Other / Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="addNotes" className="text-xs font-semibold">
                      Reason / Loan Purpose
                    </Label>
                    <Input
                      id="addNotes"
                      placeholder="e.g. Festival advance, Medical emergency, Equipment"
                      className="text-xs"
                      value={addNotes}
                      onChange={(e) => setAddNotes(e.target.value)}
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit" disabled={isSaving}
                    size="sm"
                    className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-medium gap-1.5"
                  >
                    <PlusCircle className="h-4 w-4" />
                    Disburse Loan / Add Credit
                  </Button>
                </div>
              </form>
            </TabsContent>

            {/* TAB 2: SETTLE / REPAYMENT */}
            <TabsContent value="settle" className="space-y-4 focus-visible:outline-none">
              <form onSubmit={handleSettleSubmit} className="space-y-4">
                {currentBalance <= 0 ? (
                  <div className="p-4 bg-muted/40 rounded-xl border border-dashed border-border text-center space-y-2 py-6">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                    <div className="font-semibold text-sm">No Outstanding Balance</div>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      {staff.name} does not have any active loans. Outstanding balance is ₹0.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="p-3 bg-emerald-500/10 rounded-lg border border-emerald-500/20 text-xs text-emerald-900 dark:text-emerald-300 flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-semibold">Record Repayment:</span> Deduct or settle against active loan of {formatCurrency(currentBalance)}. Balance will decrease accordingly.
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="settleAmount" className="text-xs font-semibold">
                          Repayment Amount (₹) <span className="text-destructive">*</span>
                        </Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold">
                            ₹
                          </span>
                          <Input
                            id="settleAmount"
                            type="number"
                            min="1"
                            max={currentBalance}
                            step="any"
                            placeholder="e.g. 2000"
                            className="pl-8 font-mono text-base font-bold"
                            value={settleAmount}
                            onChange={(e) => setSettleAmount(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="settleDate" className="text-xs font-semibold">
                          Settlement Date
                        </Label>
                        <div className="relative">
                          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            id="settleDate"
                            type="date"
                            className="pl-9"
                            value={settleDate}
                            onChange={(e) => setSettleDate(e.target.value)}
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* Quick Settlement Presets */}
                    <div className="space-y-1.5">
                      <Label className="text-[11px] text-muted-foreground">Quick Settlement Presets</Label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-7 px-2.5 hover:border-emerald-500 hover:text-emerald-600"
                          onClick={() => setSettleAmount(String(Math.round(currentBalance * 0.25)))}
                        >
                          25% ({formatCurrency(Math.round(currentBalance * 0.25))})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-7 px-2.5 hover:border-emerald-500 hover:text-emerald-600"
                          onClick={() => setSettleAmount(String(Math.round(currentBalance * 0.5)))}
                        >
                          50% ({formatCurrency(Math.round(currentBalance * 0.5))})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-7 px-2.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-100"
                          onClick={() => setSettleAmount(String(currentBalance))}
                        >
                          Full Settlement ({formatCurrency(currentBalance)})
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Repayment Mode</Label>
                        <Select value={settleMode} onValueChange={(val: NonNullable<StaffCreditTransaction['paymentMode']>) => setSettleMode(val)}>
                          <SelectTrigger className="w-full text-xs">
                            <SelectValue placeholder="Select mode" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="salary_deduction">Monthly Salary Deduction</SelectItem>
                            <SelectItem value="cash">Direct Cash Handover</SelectItem>
                            <SelectItem value="upi">UPI / Digital Payment</SelectItem>
                            <SelectItem value="bank_transfer">Direct Bank Transfer</SelectItem>
                            <SelectItem value="other">Adjustment / Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="settleNotes" className="text-xs font-semibold">
                          Settlement Notes
                        </Label>
                        <Input
                          id="settleNotes"
                          placeholder="e.g. Deducted from Oct salary, cash handed at salon"
                          className="text-xs"
                          value={settleNotes}
                          onChange={(e) => setSettleNotes(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onClose}>
                        Cancel
                      </Button>
                      <Button
                        type="submit" disabled={isSaving}
                        size="sm"
                        className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1.5"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Record Repayment / Settle
                      </Button>
                    </div>
                  </>
                )}
              </form>
            </TabsContent>

            {/* TAB 3: REMOVE / WAIVER */}
            <TabsContent value="remove" className="space-y-4 focus-visible:outline-none">
              <form onSubmit={handleRemoveSubmit} className="space-y-4">
                <div className="p-4 bg-destructive/10 rounded-xl border border-destructive/20 text-xs text-destructive space-y-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <ShieldAlert className="h-4 w-4 text-destructive" />
                    Admin Loan Waiver / Manual Reset
                  </div>
                  <p className="text-xs opacity-90 leading-relaxed">
                    This administrative action clears {staff.name}'s entire active loan of <strong>{formatCurrency(currentBalance)}</strong> down to <strong>₹0</strong> without recording cash collection.
                  </p>
                  <p className="text-[11px] opacity-80">
                    Use this strictly for formal owner loan waivers, festival bonuses, or correction of accidental entries. A permanent audit log will be recorded.
                  </p>
                </div>

                {currentBalance <= 0 ? (
                  <div className="p-4 bg-muted/40 rounded-xl text-center text-xs text-muted-foreground">
                    Staff currently has no outstanding loan balance to remove.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="removeReason" className="text-xs font-semibold">
                        Mandatory Reason for Loan Removal / Waiver <span className="text-destructive">*</span>
                      </Label>
                      <Textarea
                        id="removeReason"
                        rows={3}
                        placeholder="e.g. Loan officially waived by salon owner as an annual performance bonus; or entry mistake correction."
                        className="text-xs resize-none"
                        value={removeReason}
                        onChange={(e) => setRemoveReason(e.target.value)}
                        required
                      />
                    </div>

                    <div className="flex items-center space-x-2 pt-1">
                      <input
                        type="checkbox"
                        id="confirmRemoval"
                        className="rounded border-slate-300 h-4 w-4 text-rose-600 focus:ring-rose-500 cursor-pointer"
                        checked={removeConfirmChecked}
                        onChange={(e) => setRemoveConfirmChecked(e.target.checked)}
                      />
                      <label htmlFor="confirmRemoval" className="text-xs text-muted-foreground cursor-pointer">
                        I confirm that I want to waive/clear {formatCurrency(currentBalance)} for {staff.name}.
                      </label>
                    </div>

                    <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onClose}>
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="destructive"
                        size="sm"
                        disabled={isSaving || !removeConfirmChecked || !removeReason.trim()}
                        className="w-full sm:w-auto font-medium gap-1.5"
                      >
                        <Trash2 className="h-4 w-4" />
                        Confirm Loan Removal
                      </Button>
                    </div>
                  </>
                )}
              </form>
            </TabsContent>

            {/* TAB 4: TRANSACTION HISTORY LEDGER */}
            <TabsContent value="history" className="space-y-4 focus-visible:outline-none">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    <History className="h-4 w-4 text-primary" />
                    Credit & Loan Ledger History
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Chronological audit log of all advances, settlements, and waivers.
                  </p>
                </div>
                <Badge variant="outline" className="text-xs font-mono">
                  {historyList.length} total events
                </Badge>
              </div>

              {historyList.length === 0 ? (
                <div className="p-8 bg-muted/30 rounded-xl border border-dashed text-center space-y-1">
                  <Coins className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-xs font-medium text-foreground">No Credit Transactions Recorded</p>
                  <p className="text-[11px] text-muted-foreground">
                    Loans and settlements granted to {staff.name} will be tracked here.
                  </p>
                </div>
              ) : (
                <div className="border rounded-xl overflow-hidden divide-y divide-border/60 max-h-[300px] overflow-y-auto">
                  {historyList.map((tx) => {
                    const isGrant = tx.type === 'grant';
                    const isSettle = tx.type === 'settle';

                    return (
                      <div key={tx.id} className="p-2.5 sm:p-3 hover:bg-muted/30 transition-colors flex items-center justify-between gap-2 sm:gap-3 text-xs">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                          <div className={`p-1.5 sm:p-2 rounded-lg shrink-0 ${
                            isGrant
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : isSettle
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}>
                            {isGrant ? (
                              <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            ) : isSettle ? (
                              <ArrowDownLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span className="font-semibold text-foreground truncate">
                                {isGrant ? 'Loan Disbursed' : isSettle ? 'Repayment Settled' : 'Loan Waived / Cleared'}
                              </span>
                              <Badge variant="secondary" className="text-[9px] sm:text-[10px] py-0 px-1 font-mono uppercase shrink-0">
                                {tx.paymentMode ? tx.paymentMode.replace('_', ' ') : 'admin'}
                              </Badge>
                            </div>
                            <div className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span>{format(new Date(tx.date), 'dd MMM yyyy, hh:mm a')}</span>
                              {tx.notes && <span className="truncate max-w-[120px] xs:max-w-[180px] sm:max-w-none">• {tx.notes}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className={`font-mono font-bold text-xs sm:text-sm ${
                            isGrant
                              ? 'text-amber-600 dark:text-amber-400'
                              : isSettle
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {isGrant ? `+${formatCurrency(tx.amount)}` : `-${formatCurrency(tx.amount)}`}
                          </div>
                          <div className="text-[9px] sm:text-[10px] text-muted-foreground font-mono">
                            Bal: {formatCurrency(tx.balanceAfter)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
