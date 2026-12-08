import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useStaff } from '@/contexts/StaffContext';
import { getActiveShopIdSync, subscribeToActiveShop } from '@/services/salonDataService';
import { shopService } from '@/services/shopService';
import {
  StaffDailyExpense,
  fetchStaffExpenses,
  createStaffExpense,
  deleteStaffExpense,
  subscribeToStaffExpenses
} from '@/services/staffExpenseService';
import {
  Receipt,
  Plus,
  Trash2,
  Calendar as CalendarIcon,
  Store,
  User,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  Loader2,
  Coins,
  ShieldCheck,
  FileText,
  Lock
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { toast } from 'sonner';

const EXPENSE_CATEGORIES = [
  'Food / Meals',
  'Travel / Transport',
  'Tools / Supplies',
  'Cash Advance',
  'Medical / Personal',
  'Other'
];

export default function StaffExpenses() {
  const { user } = useAuth();
  const { employees } = useStaff();

  // Active Shop
  const [activeShopId, setActiveShopId] = useState<number>(() => {
    return user?.shopId ? Number(user.shopId) : getActiveShopIdSync();
  });

  useEffect(() => {
    return subscribeToActiveShop((newId) => {
      if (!user?.shopId) {
        setActiveShopId(newId);
      }
    });
  }, [user]);

  // Shop Staff Members
  const branchStaff = useMemo(() => {
    return employees.filter(e => Number(e.shopId || 1) === activeShopId);
  }, [employees, activeShopId]);

  // Logged-in Staff Member (Locked & Auto-Selected to current user profile)
  const loggedInStaff = useMemo(() => {
    // 1. Check if user has explicit staffId
    if (user?.staffId) {
      const match = branchStaff.find(s => String(s.id) === String(user.staffId));
      if (match) {
        return {
          id: String(match.id),
          name: match.name,
          role: match.role || 'Stylist'
        };
      }
    }
    // 2. Match by staffName or userName against branch staff
    if (user?.staffName || user?.userName) {
      const searchTarget = (user.staffName || user.userName || '').toLowerCase();
      const match = branchStaff.find(s =>
        (s.name && s.name.toLowerCase() === searchTarget) ||
        (s.userName && s.userName.toLowerCase() === searchTarget) ||
        (s.email && s.email.toLowerCase() === searchTarget)
      );
      if (match) {
        return {
          id: String(match.id),
          name: match.name,
          role: match.role || 'Stylist'
        };
      }
    }
    // 3. Fallback to authenticated user identity directly
    if (user?.staffName || user?.userName) {
      return {
        id: user.staffId ? String(user.staffId) : (branchStaff[0]?.id ? String(branchStaff[0].id) : '1'),
        name: user.staffName || user.userName,
        role: user.role === 'STAFF' ? 'Staff Stylist' : user.role || 'Staff Member'
      };
    }
    // 4. Fallback to first branch staff if available
    if (branchStaff.length > 0) {
      return {
        id: String(branchStaff[0].id),
        name: branchStaff[0].name,
        role: branchStaff[0].role || 'Stylist'
      };
    }
    return { id: '1', name: 'Staff Member', role: 'Stylist' };
  }, [user, branchStaff]);

  // Form State
  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const [expenseDate, setExpenseDate] = useState<string>(todayStr);
  const [amount, setAmount] = useState<string>('');
  const [category, setCategory] = useState<string>('Food / Meals');
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Expenses State for the current branch
  const [branchExpenses, setBranchExpenses] = useState<StaffDailyExpense[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [branchName, setBranchName] = useState<string>(() => `Branch #${activeShopId}`);

  useEffect(() => {
    let active = true;
    setBranchName(`Branch #${activeShopId}`);
    void shopService.getShopById(String(activeShopId))
      .then((shop) => { if (active && shop?.name) setBranchName(shop.name); })
      .catch((error) => console.error('Could not load branch name for expenses:', error));
    return () => { active = false; };
  }, [activeShopId]);

  // Month-Year for filter
  const currentMonthPrefix = useMemo(() => {
    const d = new Date(expenseDate || todayStr);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [expenseDate, todayStr]);

  const expenseScope = useRef('');
  expenseScope.current = String(activeShopId);
  const expenseRequest = useRef(0);
  const loadExpenses = async () => {
    const scope = expenseScope.current, request = ++expenseRequest.current;
    const current = () => scope === expenseScope.current && request === expenseRequest.current;

    setIsLoadingList(true);
    setBranchExpenses([]);
    try {
      const data = await fetchStaffExpenses(activeShopId);
      if (current()) setBranchExpenses(data.sort((a,b)=>b.date.localeCompare(a.date)));
    } catch (error) {
      if (current()) toast.error(error instanceof Error ? error.message : 'Could not load saved expenses.');
    } finally {
      if (current()) setIsLoadingList(false);
    }
  };

  useEffect(() => {
    loadExpenses();
    const unsubscribe = subscribeToStaffExpenses(() => loadExpenses());
    return () => { expenseRequest.current++; unsubscribe(); };
  }, [activeShopId]);

  // Handle Submit
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();

    const amtNum = parseFloat(amount);
    if (isNaN(amtNum) || amtNum <= 0) {
      toast.error('Please enter a valid expense amount greater than ₹0.');
      return;
    }

    if (!expenseDate) {
      toast.error('Please select an expense date.');
      return;
    }

    setIsSubmitting(true);
    try {
      await createStaffExpense({
        shopId: activeShopId,
        staffId: String(loggedInStaff.id),
        staffName: loggedInStaff.name,
        date: expenseDate,
        amount: amtNum,
        category: category,
        note: note.trim() || undefined
      });

      toast.success(
        `Expense of ₹${amtNum.toLocaleString('en-IN')} added for ${expenseDate}! Auto-synced to Manager Payments Tally.`
      );
      setAmount('');
      setNote('');
      loadExpenses();
    } catch (err: unknown) {
      toast.error('Failed to log expense: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete
  const handleDelete = async (id: string, amt: number) => {
    if (!window.confirm(`Delete this expense of ₹${amt.toLocaleString('en-IN')}?`)) {
      return;
    }
    try {
      await deleteStaffExpense(id, activeShopId);
      toast.success('Expense removed.');
      loadExpenses();
    } catch (err: unknown) {
      toast.error('Failed to delete expense: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto p-4 sm:p-6 text-foreground">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-500 font-bold">
              <Receipt className="h-5 w-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
              Add Salon Expenses
            </h1>
          </div>
          <p className="text-xs text-muted-foreground">
            Log daily operational and staff expenses. All recorded expenses automatically sync to your Branch Manager's Payments Tally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <Store className="h-3.5 w-3.5" />
            <span>{branchName}</span>
          </div>
          {user?.staffName && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold">
              <User className="h-3.5 w-3.5 text-amber-400" />
              <span>{user.staffName}</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Add Expense Form */}
        <div className="lg:col-span-5">
          <Card className="border border-border/80 shadow-md">
            <CardHeader className="space-y-1 pb-4">
              <div className="flex items-center gap-2 text-amber-500">
                <Plus className="h-4 w-4" />
                <CardTitle className="text-base font-bold">Log New Expense</CardTitle>
              </div>
              <CardDescription className="text-xs">
                Select today or any date to record an expense for this branch
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleAddExpense} className="space-y-4">
                {/* Expense Date */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Expense Date
                  </Label>
                  <div className="relative">
                    <Input
                      type="date"
                      value={expenseDate}
                      onChange={(e) => setExpenseDate(e.target.value)}
                      className="h-10 text-xs bg-background"
                      required
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <CalendarIcon className="h-3 w-3 text-amber-500" />
                    Defaults to today; select any date if logging past/upcoming expense
                  </p>
                </div>

                {/* Staff Member (Locked to Logged-in Staff) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-amber-500" />
                      Staff Member / Incurred By
                    </Label>
                    <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-1 py-0 px-2 font-semibold">
                      <Lock className="h-2.5 w-2.5 text-amber-500" /> Locked to You
                    </Badge>
                  </div>

                  <div className="h-10 px-3 rounded-lg border border-border/80 bg-muted/40 dark:bg-slate-900/60 flex items-center justify-between text-xs select-none">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-6 w-6 rounded-full bg-gradient-to-tr from-amber-600 to-amber-400 text-slate-950 font-bold text-[11px] flex items-center justify-center shrink-0 shadow-xs">
                        {loggedInStaff.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="truncate flex items-center gap-1.5">
                        <span className="font-semibold text-foreground truncate">
                          {loggedInStaff.name}
                        </span>
                        {loggedInStaff.role && (
                          <span className="text-[11px] text-muted-foreground truncate">
                            • {loggedInStaff.role}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-mono text-muted-foreground shrink-0 pl-2">
                      <Lock className="h-3.5 w-3.5 text-amber-500/70" />
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Expenses are automatically recorded under your account ({loggedInStaff.name}) and cannot be logged for other staff.
                  </p>
                </div>

                {/* Category */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Expense Category
                  </Label>
                  <Select
                    value={category}
                    onValueChange={setCategory}
                  >
                    <SelectTrigger className="h-10 text-xs bg-background">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-xs">
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Amount */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Expense Amount (₹)
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      type="number"
                      step="1"
                      min="1"
                      placeholder="e.g. 250"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="h-10 pl-7 text-xs font-mono font-bold bg-background"
                      required
                    />
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Description / Notes (Optional)
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. Lunch during bridal rush, Taxi fare, Scissors sharpening"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="h-10 text-xs bg-background"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md mt-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Saving Expense...
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <Plus className="h-4 w-4" /> Save & Sync to Payments Tally
                    </span>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Recent Branch Expenses List */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="border border-border/80 shadow-md">
            <CardHeader className="pb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <CardTitle className="text-base font-bold flex items-start gap-2">
                  <Coins className="h-4 w-4 shrink-0 text-amber-500" />
                  Recent Branch Expenses
                </CardTitle>
                <CardDescription className="text-xs break-words">
                  Expenses recorded for {branchName}
                </CardDescription>
              </div>

              <Badge variant="outline" className="shrink-0 text-xs bg-amber-500/10 text-amber-500 border-amber-500/30">
                {branchExpenses.length} Records
              </Badge>
            </CardHeader>

            <CardContent className="space-y-3">
              {isLoadingList ? (
                <div className="py-12 flex items-center justify-center text-muted-foreground text-xs gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                  Loading branch expenses...
                </div>
              ) : branchExpenses.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground space-y-2">
                  <Receipt className="h-8 w-8 mx-auto text-muted-foreground/40" />
                  <p className="text-xs font-semibold">No expenses recorded yet for this branch</p>
                  <p className="text-[11px] text-muted-foreground">
                    Use the form on the left to add today's or past expenses.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
                  {branchExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="min-w-0 p-3 rounded-xl border border-border/70 bg-card hover:border-amber-500/30 transition-colors flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-2 sm:space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="shrink-0 text-xs font-bold text-foreground font-mono">
                            {exp.date}
                          </span>
                          <span className="max-w-full break-words text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold border border-amber-500/20">
                            {exp.category}
                          </span>
                          <span className="shrink-0 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-0.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0" /> Synced
                          </span>
                        </div>

                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="min-w-0 break-words font-medium text-foreground">
                            {exp.staffName || 'Staff Member'}
                          </span>
                          {exp.note && (
                            <>
                              <span className="hidden sm:inline">•</span>
                              <span className="min-w-0 basis-full break-words text-muted-foreground italic sm:basis-auto">
                                "{exp.note}"
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between gap-3 border-t border-border/60 pt-2 sm:w-auto sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                        <span className="text-sm font-black text-rose-500 font-mono">
                          -₹{exp.amount.toLocaleString('en-IN')}
                        </span>
                        {(user?.role === 'ADMIN' ||
                          exp.staffId === String(loggedInStaff.id) ||
                          (exp.staffName && exp.staffName.toLowerCase() === loggedInStaff.name.toLowerCase())) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(exp.id, exp.amount)}
                            className="h-10 w-10 shrink-0 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer sm:h-8 sm:w-8"
                            title="Delete expense"
                            aria-label={`Delete ${exp.category} expense of ₹${exp.amount.toLocaleString('en-IN')}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
