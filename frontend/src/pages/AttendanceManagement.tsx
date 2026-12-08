import { shopService, type ShopRecord } from '@/services/shopService';
import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useStaff } from '@/contexts/StaffContext';
import {
  useAttendance,
  formatLocalDateKey,
  formatLocalTimeAmPm,
  getShopNameById,
  StaffAttendanceRecord,
  AttendanceStatus
} from '@/contexts/AttendanceContext';
import { getActiveShopIdSync, isManagerShopLocked, setActiveShopId, subscribeToActiveShop } from '@/services/salonDataService';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Search,
  Users,
  Store,
  UserCheck,
  CheckCheck,
  RotateCcw,
  Lock,
  FileText
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { toast } from 'sonner';

export default function AttendanceManagement() {
  const { user } = useAuth();
  const [branches, setBranches] = useState<ShopRecord[]>([]);
  useEffect(() => {
    let active = true;
    void shopService.getShopsList().then(rows => { if (active) setBranches(rows.filter(row => row.isAvailable)); })
      .catch(() => toast.error('Unable to load saved branches.'));
    return () => { active = false; };
  }, []);
  const { employees } = useStaff();
  const location = useLocation();
  const {
    getDailyAttendance,
    getMonthlyAttendance,
    approveAttendance,
    approveAllPresent,
    manualOverrideStatus
  } = useAttendance();

  // Route & Role Scoping
  // Manager view is active if on /manager/* route OR user has MANAGER role
  const isManagerRoute = location.pathname.startsWith('/manager');
  const isManagerUser = user?.role === 'MANAGER';
  const isManager = isManagerRoute || isManagerUser;
  const managerLocked = isManager;
  const isAdmin = !isManager && user?.role === 'ADMIN';

  // Branch Scope: Locked for Managers, Selectable for Admins
  const [selectedShopFilter, setSelectedShopFilter] = useState<number>(() => {
    if (isManager) {
      return user?.shopId ? Number(user.shopId) : getActiveShopIdSync();
    }
    return getActiveShopIdSync();
  });

  useEffect(() => {
    if (isManager) {
      const branchId = user?.shopId ? Number(user.shopId) : getActiveShopIdSync();
      setSelectedShopFilter(branchId);
    }
  }, [isManager, user]);

  useEffect(() => subscribeToActiveShop((shopId) => {
    setSelectedShopFilter(isManager && user?.shopId ? Number(user.shopId) : shopId);
    setSearchQuery('');
    setStatusFilter('ALL');
  }), [isManager, user?.shopId]);

  // Main View Switch: 'daily' vs 'monthly'
  const [activeTab, setActiveTab] = useState<'daily' | 'monthly'>('daily');

  // Daily View Date State (Defaults to Today YYYY-MM-DD)
  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(() => formatLocalDateKey(new Date()));

  // Daily View Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Monthly View State
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [inspectedDay, setInspectedDay] = useState<number>(now.getDate());

  // Notes Modal State
  const [selectedRecordNotes, setSelectedRecordNotes] = useState<{ name: string; notes: string; date: string } | null>(null);

  // Daily Records calculation
  const dailyStaffRecords = useMemo(() => {
    const list = getDailyAttendance(selectedDate, selectedShopFilter);
    return list.filter((item) => {
      const matchesSearch =
        !searchQuery ||
        item.staffName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.shopName.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus = statusFilter === 'ALL' || item.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [getDailyAttendance, selectedDate, selectedShopFilter, searchQuery, statusFilter]);

  // Summary Metrics for Active Scope Today
  const todayRecordsInScope = useMemo(() => {
    return getDailyAttendance(todayKey, selectedShopFilter);
  }, [getDailyAttendance, todayKey, selectedShopFilter]);

  const metrics = useMemo(() => {
    const totalStaff = todayRecordsInScope.length;
    const presentToday = todayRecordsInScope.filter((r) => r.status === 'PRESENT').length;
    const absentToday = todayRecordsInScope.filter((r) => r.status === 'ABSENT').length;
    const pendingApprovals = todayRecordsInScope.filter((r) => r.status === 'PRESENT' && !r.isApproved).length;
    const rate = totalStaff > 0 ? Math.round((presentToday / totalStaff) * 100) : 0;

    return { totalStaff, presentToday, absentToday, pendingApprovals, rate };
  }, [todayRecordsInScope]);

  // Daily Quick Navigation Handlers
  const handlePrevDay = () => {
    const current = new Date(`${selectedDate}T00:00:00`);
    current.setDate(current.getDate() - 1);
    setSelectedDate(formatLocalDateKey(current));
  };

  const handleNextDay = () => {
    const current = new Date(`${selectedDate}T00:00:00`);
    current.setDate(current.getDate() + 1);
    setSelectedDate(formatLocalDateKey(current));
  };

  const handleSetToday = () => {
    setSelectedDate(formatLocalDateKey(new Date()));
  };

  // Approver Name resolution
  const currentApproverName = useMemo(() => {
    if (user?.staffName) return user.staffName;
    if (user?.userName) return user.userName;
    if (isManager) return 'Branch Manager';
    if (isAdmin) return 'Admin';
    return 'Manager';
  }, [user, isManager, isAdmin]);

  // Handle Single Record Approval
  const handleApprove = async (record: StaffAttendanceRecord) => {
    try {
      await approveAttendance(record.id, currentApproverName);
    } catch {
      toast.error('Failed to approve attendance.');
    }
  };

  // Handle Batch Approve All Present
  const handleBatchApprove = async () => {
    try {
      await approveAllPresent(selectedDate, selectedShopFilter, currentApproverName);
    } catch {
      toast.error('Failed to batch approve attendance.');
    }
  };

  // Monthly Calendar Matrix Generation
  const monthlyData = useMemo(() => {
    return getMonthlyAttendance(selectedYear, selectedMonth, selectedShopFilter);
  }, [getMonthlyAttendance, selectedYear, selectedMonth, selectedShopFilter]);

  const daysInSelectedMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth, 0).getDate();
  }, [selectedYear, selectedMonth]);

  const firstDayOfMonthWeekDay = useMemo(() => {
    return new Date(selectedYear, selectedMonth - 1, 1).getDay(); // 0 = Sun, 1 = Mon...
  }, [selectedYear, selectedMonth]);

  // Export CSV Handler
  const handleExportCsv = () => {
    const rows = [
      ['ApplePai CRM - Monthly Staff Attendance Report'],
      [
        `Month/Year: ${selectedMonth}/${selectedYear}`,
        `Branch Filter: ${getShopNameById(selectedShopFilter)}`
      ],
      [''],
      ['Staff Name', 'Role', 'Branch', 'Date', 'Status', 'Punch In Time', 'Approval Status', 'Approved By', 'Notes']
    ];

    Object.entries(monthlyData).forEach(([dateStr, staffList]) => {
      staffList.forEach((item) => {
        const matchedEmp = employees.find((e) => String(e.id) === item.staffId);
        rows.push([
          `"${item.staffName}"`,
          `"${matchedEmp?.role || 'Barber & Stylist'}"`,
          `"${item.shopName}"`,
          item.date,
          item.status,
          item.punchInTime || '—',
          item.isApproved ? 'Approved' : 'Pending',
          `"${item.approvedBy || '—'}"`,
          `"${item.notes || ''}"`
        ]);
      });
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `saloniq_attendance_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Attendance CSV exported successfully.');
  };

  // Print View Handler
  const handlePrint = () => {
    window.print();
  };

  const isTodaySelected = selectedDate === todayKey;

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12 text-foreground animate-in fade-in duration-200">
      {/* Greeting Banner */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-transparent p-4 sm:p-5 rounded-2xl border-2 border-amber-500/30 dark:border-amber-500/20 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <CalendarCheck className="w-3.5 h-3.5" />
            {isManager ? 'Branch Staff Attendance' : 'Salon Operations Attendance'}
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            Staff Attendance Management
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {isManager
              ? 'Verify daily punch-ins, approve attendance, and review monthly attendance records for your branch.'
              : 'Real-time punch-in verification, supervisor approvals, and comprehensive salon monthly logs.'}
          </p>
        </div>

        {/* Branch Context & Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
          {/* Branch Filter: Locked Pill for Manager, Dropdown for Admin */}
          {isManager ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-300">
              <Store className="w-3.5 h-3.5 text-amber-500" />
              <span>{getShopNameById(selectedShopFilter)}</span>
              <Badge variant="outline" className="text-[10px] ml-1 bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300">
                <Lock className="w-2.5 h-2.5 mr-0.5" /> Branch Locked
              </Badge>
            </div>
          ) : (
            <div className="min-w-[190px]">
              <Select
                value={String(selectedShopFilter)}
                onValueChange={(val) => {
                  const shopId = Number(val);
                  if (!setActiveShopId(shopId, isAdmin)) {
                    toast.error('This branch cannot be selected for the current account.');
                    setSelectedShopFilter(getActiveShopIdSync());
                  }
                }}
              >
                <SelectTrigger className="bg-background border-input text-foreground text-xs h-9 font-semibold">
                  <SelectValue placeholder="Select Branch" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border text-foreground">
                  {branches.map(branch => <SelectItem key={branch.id} value={branch.id} className="text-xs font-medium">{branch.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Batch Approve All Present (Daily Tab) */}
          {activeTab === 'daily' && (
            <Button
              onClick={handleBatchApprove}
              size="sm"
              className="h-9 px-3.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 mr-1.5" />
              Approve All Present
            </Button>
          )}

          {/* Export & Print (Monthly Tab) */}
          {activeTab === 'monthly' && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="h-9 text-xs border-border hover:bg-muted text-foreground cursor-pointer font-semibold"
              >
                <Download className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                Export CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrint}
                className="h-9 text-xs border-border hover:bg-muted text-foreground cursor-pointer font-semibold"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                Print Report
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* KPI Overview Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Staff */}
        <Card className="bg-card/70 border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Total Staff</p>
              <p className="text-2xl font-bold mt-1 text-foreground">{metrics.totalStaff}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Active team members</p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* Present Today */}
        <Card className="bg-card/70 border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider">Present Today</p>
              <div className="flex items-baseline gap-1.5 mt-1">
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{metrics.presentToday}</p>
                <span className="text-xs text-muted-foreground font-medium">({metrics.rate}%)</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Punched in shifts</p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* Absent Today */}
        <Card className="bg-card/70 border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold uppercase tracking-wider">Absent Today</p>
              <p className="text-2xl font-bold mt-1 text-rose-600 dark:text-rose-400">{metrics.absentToday}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Unpunched / auto-absent</p>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* Pending Approvals */}
        <Card className="bg-card/70 border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold uppercase tracking-wider">Pending Approvals</p>
              <p className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">{metrics.pendingApprovals}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Awaiting supervisor approval</p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tab Switcher: Daily vs Monthly */}
      <div className="flex items-center justify-between">
        <div className="inline-flex p-1 bg-muted/80 rounded-xl border border-border/60 shadow-inner">
          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'daily'
                ? 'bg-background text-foreground shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarIcon className="h-3.5 w-3.5 text-amber-500" />
            <span>Daily Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'monthly'
                ? 'bg-background text-foreground shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarCheck className="h-3.5 w-3.5 text-amber-500" />
            <span>Monthly Attendance Calendar</span>
          </button>
        </div>
      </div>

      {/* TAB 1: DAILY ATTENDANCE VIEW */}
      {activeTab === 'daily' && (
        <Card className="bg-card border border-border/80 shadow-md rounded-2xl overflow-hidden">
          <CardHeader className="p-4 sm:p-5 pb-3 sm:pb-4 border-b border-border/70 space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
              {/* Stepper with Previous Day, Date Picker, and Next Day */}
              <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                <div className="flex items-center rounded-lg border border-border bg-card overflow-hidden shadow-xs flex-1 sm:flex-initial justify-between sm:justify-start">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handlePrevDay}
                    className="h-9 px-2 sm:px-2.5 rounded-none border-r border-border text-xs font-semibold hover:bg-muted gap-1 text-foreground"
                    title="View Previous Day"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Prev</span>
                  </Button>

                  <div className="flex items-center px-2 sm:px-3 py-1 bg-background text-xs font-bold text-foreground">
                    <CalendarIcon className="w-3.5 h-3.5 text-amber-500 mr-1.5 sm:mr-2 shrink-0" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                      className="bg-transparent border-none text-foreground text-xs font-bold focus:outline-hidden p-0 max-w-[130px]"
                    />
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleNextDay}
                    className="h-9 px-2 sm:px-2.5 rounded-none border-l border-border text-xs font-semibold hover:bg-muted gap-1 text-foreground"
                    title="View Next Day"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>

                {!isTodaySelected && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSetToday}
                    className="text-xs h-9 px-2.5 border-2 border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-bold gap-1 shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Today
                  </Button>
                )}
              </div>

              {/* Search & Status Filter */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    placeholder="Search staff..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-9 pl-9 bg-background border-input text-xs text-foreground placeholder:text-muted-foreground w-full"
                  />
                </div>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-9 w-28 sm:w-32 bg-background border-input text-xs text-foreground font-medium shrink-0">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border text-foreground text-xs">
                    <SelectItem value="ALL">All Status</SelectItem>
                    <SelectItem value="PRESENT">Present</SelectItem>
                    <SelectItem value="ABSENT">Absent</SelectItem>
                    <SelectItem value="PENDING">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>

          {/* Daily Staff Attendance Section (Dual-View) */}
          <CardContent className="p-0">
            {/* Mobile Cards View (Smartphone < 768px) */}
            <div className="block md:hidden p-2.5 sm:p-3 grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 sm:gap-3">
              {dailyStaffRecords.length === 0 ? (
                <div className="col-span-full py-10 text-center text-muted-foreground text-xs">
                  No staff records found matching the active criteria.
                </div>
              ) : (
                dailyStaffRecords.map((item) => {
                  const matchedEmp = employees.find((e) => String(e.id) === item.staffId);

                  return (
                    <div
                      key={`mobile-${item.id}`}
                      className="p-2.5 sm:p-3.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-xs space-y-2 sm:space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        {/* Top Row: Avatar + Name & Role + Status Badge */}
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center overflow-hidden shrink-0 text-amber-700 dark:text-amber-300 font-bold text-xs">
                              {matchedEmp?.photo ? (
                                <img src={matchedEmp.photo} alt={item.staffName} className="h-full w-full object-cover" />
                              ) : (
                                item.staffName.charAt(0).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-xs sm:text-sm text-foreground truncate">{item.staffName}</p>
                              <div className="flex items-center gap-1 text-[10px] sm:text-xs text-muted-foreground">
                                <span className="truncate">{matchedEmp?.role || 'Stylist'}</span>
                                <span>•</span>
                                <span className="truncate">{item.shopName}</span>
                              </div>
                            </div>
                          </div>

                          {/* Status Badge */}
                          <div className="shrink-0">
                            {item.status === 'PRESENT' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                Present
                              </span>
                            )}
                            {item.status === 'ABSENT' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                                <AlertCircle className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                Absent
                              </span>
                            )}
                            {item.status === 'PENDING' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                                <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                Pending
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Metrics: Punch In Time + Supervisor Approval */}
                        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 bg-muted/40 dark:bg-muted/20 p-2 sm:p-2.5 rounded-lg text-[10px] sm:text-xs">
                          <div>
                            <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold">Punch In Time</div>
                            <div className="mt-0.5">
                              {item.punchInTime ? (
                                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                                  {item.punchInTime}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/60 font-mono">—</span>
                              )}
                            </div>
                          </div>

                          <div>
                            <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold">Approval</div>
                            <div className="mt-0.5 truncate">
                              {item.status === 'PRESENT' ? (
                                item.isApproved ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                                    <ShieldCheck className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                                    Approved {item.approvedBy ? `(${item.approvedBy})` : ''}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                                    <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                                    Pending
                                  </span>
                                )
                              ) : (
                                <span className="text-muted-foreground/60">N/A</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Notes Section */}
                        {item.notes && (
                          <div className="text-[10px] sm:text-xs pt-0.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRecordNotes({ name: item.staffName, notes: item.notes || '', date: item.date })}
                              className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1.5 text-left font-medium p-1.5 rounded bg-amber-500/10 w-full"
                            >
                              <FileText className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                              <span className="truncate">{item.notes}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Actions Bar (Responsive touch targets) */}
                      <div className="space-y-1.5 pt-1.5 border-t border-border/60">
                        {item.status === 'PRESENT' && !item.isApproved && (
                          <Button
                            size="sm"
                            onClick={() => handleApprove(item)}
                            className="w-full h-8 sm:h-10 min-h-[36px] sm:min-h-[44px] text-[11px] sm:text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5" />
                            Approve Attendance
                          </Button>
                        )}

                        <div className="flex items-center gap-1.5">
                          {item.status !== 'PRESENT' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => manualOverrideStatus(item.staffId, item.date, 'PRESENT', currentApproverName)}
                              className="flex-1 h-8 sm:h-9 min-h-[36px] sm:min-h-[40px] text-[10px] sm:text-xs px-1.5 sm:px-3 border-border hover:bg-muted text-emerald-600 dark:text-emerald-400 font-semibold cursor-pointer"
                            >
                              Mark Present
                            </Button>
                          )}

                          {item.status !== 'ABSENT' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => manualOverrideStatus(item.staffId, item.date, 'ABSENT', currentApproverName)}
                              className="flex-1 h-8 sm:h-9 min-h-[36px] sm:min-h-[40px] text-[10px] sm:text-xs px-1.5 sm:px-3 border-border hover:bg-muted text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                            >
                              Mark Absent
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table View (Tablet & Desktop >= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground border-b border-border/80 text-[11px] uppercase tracking-wider font-bold">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">Punch In Time</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Supervisor Approval</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-medium">
                  {dailyStaffRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-muted-foreground">
                        No staff records found matching the active criteria.
                      </td>
                    </tr>
                  ) : (
                    dailyStaffRecords.map((item) => {
                      const matchedEmp = employees.find((e) => String(e.id) === item.staffId);

                      return (
                        <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                          {/* Staff Profile */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center overflow-hidden shrink-0 text-amber-700 dark:text-amber-300 font-bold text-xs">
                                {matchedEmp?.photo ? (
                                  <img src={matchedEmp.photo} alt={item.staffName} className="h-full w-full object-cover" />
                                ) : (
                                  item.staffName.charAt(0).toUpperCase()
                                )}
                              </div>
                              <div>
                                <p className="font-bold text-foreground">{item.staffName}</p>
                                <p className="text-[11px] text-muted-foreground">{matchedEmp?.role || 'Stylist'}</p>
                              </div>
                            </div>
                          </td>

                          {/* Branch */}
                          <td className="py-3.5 px-4 text-muted-foreground">
                            {item.shopName}
                          </td>

                          {/* Punch In Time */}
                          <td className="py-3.5 px-4">
                            {item.punchInTime ? (
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5" />
                                {item.punchInTime}
                              </span>
                            ) : (
                              <span className="text-muted-foreground/60 font-mono">—</span>
                            )}
                          </td>

                          {/* Status Badge */}
                          <td className="py-3.5 px-4">
                            {item.status === 'PRESENT' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                <CheckCircle2 className="w-3 h-3" />
                                Present
                              </span>
                            )}
                            {item.status === 'ABSENT' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                                <AlertCircle className="w-3 h-3" />
                                Absent
                              </span>
                            )}
                            {item.status === 'PENDING' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                                <Clock className="w-3 h-3" />
                                Pending
                              </span>
                            )}
                          </td>

                          {/* Approval Status */}
                          <td className="py-3.5 px-4">
                            {item.status === 'PRESENT' ? (
                              item.isApproved ? (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  Approved {item.approvedBy ? `(${item.approvedBy})` : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-xs font-bold">
                                  <Clock className="w-3.5 h-3.5" />
                                  Pending Approval
                                </span>
                              )
                            ) : (
                              <span className="text-muted-foreground/60 text-[11px]">N/A</span>
                            )}
                          </td>

                          {/* Notes */}
                          <td className="py-3.5 px-4 text-muted-foreground text-xs max-w-xs truncate">
                            {item.notes ? (
                              <button
                                type="button"
                                onClick={() => setSelectedRecordNotes({ name: item.staffName, notes: item.notes || '', date: item.date })}
                                className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 text-left font-medium"
                              >
                                <FileText className="w-3 h-3" />
                                <span className="truncate max-w-[150px]">{item.notes}</span>
                              </button>
                            ) : (
                              <span className="text-muted-foreground/50">—</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right space-x-1.5">
                            {item.status === 'PRESENT' && !item.isApproved && (
                              <Button
                                size="sm"
                                onClick={() => handleApprove(item)}
                                className="h-7 px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                                Approve
                              </Button>
                            )}

                            {/* Quick Manual Status Overrides for Manager / Admin */}
                            {item.status !== 'PRESENT' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => manualOverrideStatus(item.staffId, item.date, 'PRESENT', currentApproverName)}
                                className="h-7 px-2 text-[10px] border-border hover:bg-muted text-emerald-600 dark:text-emerald-400 font-semibold cursor-pointer"
                              >
                                Mark Present
                              </Button>
                            )}

                            {item.status !== 'ABSENT' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => manualOverrideStatus(item.staffId, item.date, 'ABSENT', currentApproverName)}
                                className="h-7 px-2 text-[10px] border-border hover:bg-muted text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                              >
                                Mark Absent
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 2: MONTHLY ATTENDANCE CALENDAR & SUMMARY */}
      {activeTab === 'monthly' && (
        <div className="space-y-4 sm:space-y-6">
          {/* Month & Year Selectors Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-card border border-border/80 p-3.5 sm:p-4 rounded-xl shadow-xs">
            <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
              <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider shrink-0 hidden sm:inline">Calendar:</span>
              <Select
                value={String(selectedMonth)}
                onValueChange={(val) => setSelectedMonth(Number(val))}
              >
                <SelectTrigger className="h-9 flex-1 sm:w-36 bg-background border-input text-xs text-foreground font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border text-foreground text-xs">
                  {[
                    'January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December'
                  ].map((m, idx) => (
                    <SelectItem key={m} value={String(idx + 1)} className="font-medium">{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={String(selectedYear)}
                onValueChange={(val) => setSelectedYear(Number(val))}
              >
                <SelectTrigger className="h-9 w-24 sm:w-28 bg-background border-input text-xs text-foreground font-semibold shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border text-foreground text-xs">
                  {[2025, 2026, 2027].map((yr) => (
                    <SelectItem key={yr} value={String(yr)} className="font-medium">{yr}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
              Select any day to inspect staff records below
            </p>
          </div>

          {/* Mobile Day Picker Ribbon (Smartphones < 768px) */}
          <Card className="block md:hidden bg-card border border-border/80 shadow-md rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground">Select Day:</span>
              <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                Day {inspectedDay} ({['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][selectedMonth - 1]} {selectedYear})
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1 px-0.5">
              {Array.from({ length: daysInSelectedMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const dayRecords = monthlyData[dateKey] || [];
                const presentCount = dayRecords.filter((r) => r.status === 'PRESENT').length;
                const absentCount = dayRecords.filter((r) => r.status === 'ABSENT').length;
                const isSelected = inspectedDay === dayNum;
                const isCurrentToday = dateKey === todayKey;
                const dayDate = new Date(selectedYear, selectedMonth - 1, dayNum);
                const dayOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayDate.getDay()];

                return (
                  <button
                    key={`mobile-day-${dayNum}`}
                    type="button"
                    onClick={() => setInspectedDay(dayNum)}
                    className={`shrink-0 w-[3.25rem] h-16 rounded-xl flex flex-col items-center justify-center p-1 transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 font-bold border-amber-500 shadow-md ring-2 ring-amber-500/30'
                        : isCurrentToday
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/60 font-bold'
                          : 'bg-card border-border/70 hover:bg-muted text-foreground'
                    }`}
                  >
                    <span className={`text-[10px] uppercase font-semibold ${isSelected ? 'text-slate-900' : 'text-muted-foreground'}`}>
                      {dayOfWeek}
                    </span>
                    <span className="text-sm font-black">{dayNum}</span>
                    <div className="flex items-center gap-1 mt-0.5">
                      {presentCount > 0 && <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-slate-950' : 'bg-emerald-500'}`} />}
                      {absentCount > 0 && <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-rose-950' : 'bg-rose-500'}`} />}
                      {presentCount === 0 && absentCount === 0 && <span className="h-1 w-1 rounded-full bg-muted-foreground/30" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Desktop Calendar Grid Card (Tablet & Desktop >= 768px) */}
          <Card className="hidden md:block bg-card border border-border/80 shadow-md rounded-2xl p-5">
            <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-bold text-muted-foreground uppercase tracking-wider">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {/* Blank pad cells before month start */}
              {Array.from({ length: firstDayOfMonthWeekDay }).map((_, i) => (
                <div key={`blank-${i}`} className="h-20 sm:h-24 rounded-xl bg-muted/20 border border-border/40 opacity-40" />
              ))}

              {/* Day Cells */}
              {Array.from({ length: daysInSelectedMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const dayRecords = monthlyData[dateKey] || [];

                const presentCount = dayRecords.filter((r) => r.status === 'PRESENT').length;
                const absentCount = dayRecords.filter((r) => r.status === 'ABSENT').length;
                const isSelected = inspectedDay === dayNum;
                const isCurrentToday = dateKey === todayKey;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => setInspectedDay(dayNum)}
                    className={`h-20 sm:h-24 p-2.5 rounded-xl text-left border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-amber-500/10 border-2 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
                        : isCurrentToday
                          ? 'bg-card border-amber-500/60 font-bold'
                          : 'bg-card border-border/70 hover:border-amber-500/40 hover:bg-muted/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold ${isSelected ? 'text-amber-600 dark:text-amber-400' : isCurrentToday ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
                        {dayNum}
                      </span>
                      {isCurrentToday && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-extrabold uppercase">
                          Today
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      {presentCount > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-1.5 py-0.5 truncate">
                          ● {presentCount} Present
                        </div>
                      )}
                      {absentCount > 0 && (
                        <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded px-1.5 py-0.5 truncate">
                          ● {absentCount} Absent
                        </div>
                      )}
                      {presentCount === 0 && absentCount === 0 && (
                        <div className="text-[10px] text-muted-foreground/60 italic px-1">
                          No shifts
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Inspected Day Detail Table Card (Dual-View) */}
          <Card className="bg-card border border-border/80 shadow-md rounded-2xl">
            <CardHeader className="p-3.5 sm:p-4 border-b border-border/70 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Day {inspectedDay} Records</span>
                </CardTitle>
                <CardDescription className="text-[11px] sm:text-xs text-muted-foreground">
                  Individual logs for {inspectedDay} {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][selectedMonth - 1]} {selectedYear}
                </CardDescription>
              </div>

              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[11px] sm:text-xs font-bold shrink-0">
                {(monthlyData[`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(inspectedDay).padStart(2, '0')}`] || []).length} Staff
              </Badge>
            </CardHeader>

            <CardContent className="p-0">
              {/* Mobile Inspected Day Card Feed (< 768px) */}
              <div className="block md:hidden p-3 space-y-2.5">
                {(monthlyData[`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(inspectedDay).padStart(2, '0')}`] || []).length === 0 ? (
                  <div className="py-8 text-center text-muted-foreground text-xs">
                    No staff shifts logged for this date.
                  </div>
                ) : (
                  (monthlyData[`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(inspectedDay).padStart(2, '0')}`] || []).map((item) => (
                    <div key={`m-inspect-${item.id}`} className="p-3 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-2xs space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-xs sm:text-sm text-foreground truncate">{item.staffName}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{item.shopName}</p>
                        </div>
                        <div className="shrink-0">
                          {item.status === 'PRESENT' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              Present
                            </span>
                          )}
                          {item.status === 'ABSENT' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                              Absent
                            </span>
                          )}
                          {item.status === 'PENDING' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                              Pending
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/50 text-muted-foreground">
                        <span className="font-mono flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <Clock className="w-3 h-3" /> {item.punchInTime || '—'}
                        </span>
                        <span className="font-semibold text-foreground truncate max-w-[150px]">
                          {item.isApproved ? `Approved (${item.approvedBy || 'Manager'})` : 'Pending Approval'}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-[10px] text-muted-foreground line-clamp-1 italic bg-muted/40 px-2 py-0.5 rounded">
                          Note: {item.notes}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table View (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border/80 text-[11px] uppercase tracking-wider font-bold">
                    <tr>
                      <th className="py-3 px-4">Staff Name</th>
                      <th className="py-3 px-4">Branch</th>
                      <th className="py-3 px-4">Punch In Time</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Supervisor Approval</th>
                      <th className="py-3 px-4">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-medium">
                    {(monthlyData[`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(inspectedDay).padStart(2, '0')}`] || []).map((item) => (
                      <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-bold text-foreground">{item.staffName}</td>
                        <td className="py-3 px-4 text-muted-foreground">{item.shopName}</td>
                        <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {item.punchInTime || '—'}
                        </td>
                        <td className="py-3 px-4">
                          {item.status === 'PRESENT' && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              Present
                            </span>
                          )}
                          {item.status === 'ABSENT' && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                              Absent
                            </span>
                          )}
                          {item.status === 'PENDING' && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {item.isApproved ? (
                            <span className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                              Approved ({item.approvedBy || 'Manager'})
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400 text-xs font-semibold">
                              Pending Approval
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground max-w-xs truncate">{item.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Notes View Modal */}
      {selectedRecordNotes && (
        <Dialog open={!!selectedRecordNotes} onOpenChange={() => setSelectedRecordNotes(null)}>
          <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[85vh] overflow-y-auto bg-card border-border text-foreground p-4 sm:p-6 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-500" />
                Shift Note: {selectedRecordNotes.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Logged attendance note for {selectedRecordNotes.date}
              </DialogDescription>
            </DialogHeader>
            <div className="p-4 bg-muted/50 rounded-xl border border-border text-sm text-foreground">
              "{selectedRecordNotes.notes}"
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setSelectedRecordNotes(null)}
                className="text-xs h-9 min-h-[40px] w-full sm:w-auto font-semibold"
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
