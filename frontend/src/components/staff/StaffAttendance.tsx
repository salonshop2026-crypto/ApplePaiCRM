import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useStaff } from '@/contexts/StaffContext';
import { useAttendance, formatLocalDateKey, formatLocalTimeAmPm, getShopNameById } from '@/contexts/AttendanceContext';
import { getActiveShopIdSync, subscribeToActiveShop } from '@/services/salonDataService';
import { summarizeStaffAttendance } from '@/services/staffAttendanceSummary';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertCircle,
  Calendar as CalendarIcon,
  Store,
  Fingerprint,
  TrendingUp,
  History,
  FileText,
  User,
  Lock
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export default function StaffAttendance() {
  const { user } = useAuth();
  const { employees } = useStaff();
  const { markPresent, getStaffHistory, records } = useAttendance();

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
  // Logged-in Staff Member Identity
  const loggedInStaff = useMemo(() => {
    // 1. Explicit staffId match
    if (user?.staffId) {
      const match = employees.find(s => String(s.id) === String(user.staffId));
      if (match) {
        return {
          id: String(match.id),
          name: match.name,
          role: match.role || 'Barber & Stylist',
          shopId: Number(match.shopId || 1)
        };
      }
    }
    // 2. Name or userName match
    if (user?.staffName || user?.userName) {
      const searchTarget = (user.staffName || user.userName || '').toLowerCase();
      const match = employees.find(s =>
        (s.name && s.name.toLowerCase() === searchTarget) ||
        (s.userName && s.userName.toLowerCase() === searchTarget) ||
        (s.email && s.email.toLowerCase() === searchTarget)
      );
      if (match) {
        return {
          id: String(match.id),
          name: match.name,
          role: match.role || 'Barber & Stylist',
          shopId: Number(match.shopId || 1)
        };
      }
    }
    // Never guess a staff identity. Attendance must be tied to the authenticated
    // user's authoritative staff association.
    return null;
  }, [user, employees]);

  // Live Clock
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Today's Formatted String
  const todayKey = useMemo(() => formatLocalDateKey(currentTime), [currentTime]);
  const formattedTodayString = useMemo(() => {
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(currentTime);
  }, [currentTime]);

  // Today's Attendance Record for Current Staff
  const todayRecord = useMemo(() => {
    if (!loggedInStaff) return null;
    return records.find(r => String(r.staffId) === loggedInStaff.id && r.shopId === loggedInStaff.shopId && r.date === todayKey);
  }, [loggedInStaff, records, todayKey]);

  // Optional Note State
  const [punchNote, setPunchNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 30-Day History for Logged-In Staff
  const staffHistory = useMemo(() => {
    if (!loggedInStaff) return [];
    return getStaffHistory(loggedInStaff.id, 30)
      .filter(record => record.staffId === loggedInStaff.id && record.shopId === loggedInStaff.shopId);
  }, [loggedInStaff, getStaffHistory]);

  // Summary Metrics
  const summaryMetrics = useMemo(() => {
    return loggedInStaff
      ? summarizeStaffAttendance(staffHistory, loggedInStaff.id, loggedInStaff.shopId)
      : { presentCount: 0, pendingApprovalCount: 0, absentCount: 0, rate: 0 };
  }, [staffHistory, loggedInStaff]);

  const handlePunchIn = async () => {
    if (!loggedInStaff) return;
    setIsSubmitting(true);
    try {
      const res = await markPresent(loggedInStaff.id, loggedInStaff.shopId, formatLocalTimeAmPm(new Date()), punchNote);
      if (res.success) {
        setPunchNote('');
      } else {
        toast.error(res.message || 'Could not mark attendance.');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error marking attendance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const branchName = useMemo(() => {
    return getShopNameById(loggedInStaff?.shopId || activeShopId);
  }, [loggedInStaff, activeShopId]);

  return (
    <div className="min-w-0 space-y-6 max-w-6xl mx-auto p-4 sm:p-6 text-foreground animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-transparent p-5 rounded-2xl border-2 border-amber-500/30 dark:border-amber-500/20 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <CalendarCheck className="w-3.5 h-3.5" />
            Stylist & Staff Attendance
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground break-words">
            Welcome, {loggedInStaff?.name}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Daily punch-in tracker, supervisor approvals, and personal 30-day attendance history.
          </p>
        </div>

        {/* Branch Pill & Live Clock */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex max-w-full items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold">
            <Store className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 break-words">{branchName}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-background border border-border shadow-xs text-xs font-mono font-bold text-foreground">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>{currentTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}</span>
          </div>
        </div>
      </div>

      {!loggedInStaff && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-bold">Staff profile association required</p>
            <p className="text-xs mt-1">Your authenticated account is not linked to a staff profile. Contact an Admin before marking attendance.</p>
          </div>
        </div>
      )}

      {/* Main Punch-In Card & Overview Metrics */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5">
        {/* Punch-In Card */}
        <Card className="min-w-0 bg-card border border-border/80 shadow-md rounded-2xl overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/70">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <Fingerprint className="w-5 h-5 text-amber-500" />
                  Daily Punch-In Status
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  {formattedTodayString}
                </CardDescription>
              </div>

              {todayRecord?.status === 'PRESENT' ? (
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 px-3 py-1 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Present Today
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 px-3 py-1 text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Punch-In Pending
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-6 space-y-4 sm:space-y-6">
            {todayRecord?.status === 'PRESENT' ? (
              /* Already Punched In View */
              <div className="space-y-4">
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3.5 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 sm:gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold uppercase tracking-wider">Attendance Confirmed</p>
                      <h3 className="text-xl font-black text-emerald-700 dark:text-emerald-300 break-words">
                        Present at {todayRecord.punchInTime || 'Morning Shift'}
                      </h3>
                      {todayRecord.notes && (
                        <p className="text-xs text-muted-foreground mt-1 italic break-words">
                          "{todayRecord.notes}"
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Approval State Badge */}
                  <div className="max-w-full lg:text-right">
                    {todayRecord.isApproved ? (
                      <div className="inline-flex max-w-full items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold break-words">
                        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        Approved by {todayRecord.approvedBy || 'Manager'}
                      </div>
                    ) : (
                      <div className="inline-flex max-w-full items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold break-words">
                        <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        Pending Approval (Manager / Admin)
                      </div>
                    )}
                  </div>
                </div>

                <Button
                  disabled
                  className="w-full min-h-11 h-auto py-2 whitespace-normal text-center bg-muted border border-border text-muted-foreground cursor-not-allowed font-semibold text-xs"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Attendance Already Marked for Today
                </Button>
              </div>
            ) : (
              /* Punch-In Action Form */
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="punchNote" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-amber-500" />
                    Shift Remarks / Notes (Optional)
                  </Label>
                  <Input
                    id="punchNote"
                    value={punchNote}
                    onChange={(e) => setPunchNote(e.target.value)}
                    placeholder="e.g. On time for 10:00 AM bridal appointments"
                    className="bg-background border-input text-xs text-foreground placeholder:text-muted-foreground h-10"
                  />
                </div>

                <Button
                  onClick={handlePunchIn}
                  disabled={isSubmitting || !loggedInStaff}
                  className="w-full h-12 bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-slate-950 font-extrabold text-sm shadow-md shadow-amber-500/20 transition-all cursor-pointer"
                >
                  <Fingerprint className="w-5 h-5 mr-2" />
                  {isSubmitting ? 'Recording Punch-In...' : 'Mark Present (Punch In)'}
                </Button>
                <p className="text-[11px] text-center text-muted-foreground">
                  Your punch-in timestamp is submitted and forwarded to your branch supervisor for verification.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 30-Day Metrics Cards */}
        <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <Card className="min-w-0 sm:col-span-2 xl:col-span-1 bg-card border border-border/80 shadow-md rounded-2xl p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-amber-500" />
              30-Day Attendance Rate
            </p>
            <div className="text-3xl font-extrabold text-foreground mt-2">
              {summaryMetrics.rate}%
            </div>
            <div className="w-full bg-muted rounded-full h-2 mt-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-amber-500 to-emerald-500 h-2 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, summaryMetrics.rate))}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Approved shifts in your last 30 calendar days
            </p>
          </Card>

            <Card className="min-w-0 bg-card border border-border/80 shadow-xs p-4 rounded-xl">
              <p className="text-[11px] text-muted-foreground font-semibold uppercase">Days Present</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{summaryMetrics.presentCount}</p>
              <p className="text-[10px] text-muted-foreground">Approved shifts</p>
              {summaryMetrics.pendingApprovalCount > 0 && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                  {summaryMetrics.pendingApprovalCount} punch-in{summaryMetrics.pendingApprovalCount === 1 ? '' : 's'} awaiting approval
                </p>
              )}
            </Card>

            <Card className="min-w-0 bg-card border border-border/80 shadow-xs p-4 rounded-xl">
              <p className="text-[11px] text-muted-foreground font-semibold uppercase">Days Absent</p>
              <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">{summaryMetrics.absentCount}</p>
              <p className="text-[10px] text-muted-foreground">Unpunched / off</p>
            </Card>
        </div>
      </div>

      {/* 30-Day Attendance History Table Card */}
      <Card className="bg-card border border-border/80 shadow-md rounded-2xl overflow-hidden">
        <CardHeader className="p-5 pb-3 border-b border-border/70">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <History className="w-4 h-4 text-amber-500" />
                My 30-Day Attendance Record
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Complete daily log of your shifts, punch timestamps, and supervisor approvals
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {/* Touch-friendly attendance records while the sidebar limits table width. */}
          <div className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-2 min-[1800px]:hidden">
            {staffHistory.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground lg:col-span-2">
                No attendance records found for this period.
              </div>
            ) : (
              staffHistory.map((item) => {
                const itemDate = new Date(`${item.date}T00:00:00`);
                const dayName = itemDate.toLocaleDateString('en-IN', { weekday: 'short' });
                const formattedDate = itemDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric'
                });

                return (
                  <div key={item.id} className="min-w-0 rounded-xl border border-border/70 p-3.5 space-y-3 hover:bg-muted/20 transition-colors">
                    {/* Top Row: Date, Day & Status Badge */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
                        <span>{formattedDate}</span>
                        <span className="text-[11px] font-normal text-muted-foreground">({dayName})</span>
                        {item.date === todayKey && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                            Today
                          </span>
                        )}
                      </div>

                      <div>
                        {item.status === 'PRESENT' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                            <CheckCircle2 className="w-3 h-3" />
                            Present
                          </span>
                        )}
                        {item.status === 'ABSENT' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                            <AlertCircle className="w-3 h-3" />
                            Absent
                          </span>
                        )}
                        {item.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                            <Clock className="w-3 h-3" />
                            Pending
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle Row: Punch In Time & Supervisor Approval */}
                    <div className="grid min-w-0 gap-2 text-xs">
                      <div className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-muted-foreground text-[11px]">
                        <Clock className="w-3 h-3 shrink-0 text-amber-500" />
                        <span>Punch: </span>
                        {item.punchInTime ? (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{item.punchInTime}</span>
                        ) : (
                          <span>—</span>
                        )}
                      </div>

                      <div className="min-w-0 break-words">
                        {item.status === 'PRESENT' ? (
                          item.isApproved ? (
                            <span className="inline-flex max-w-full items-start gap-1 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold break-words">
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              Approved {item.approvedBy ? `(${item.approvedBy})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex max-w-full items-center gap-1 text-amber-600 dark:text-amber-400 text-[11px] font-bold">
                              <Clock className="w-3 h-3 shrink-0" />
                              Pending Approval
                            </span>
                          )
                        ) : (
                          <span className="text-muted-foreground/50 text-[11px]">N/A</span>
                        )}
                      </div>
                    </div>

                    {/* Notes row if present */}
                    {item.notes && (
                      <div className="text-[11px] text-muted-foreground bg-muted/40 p-2 rounded-lg italic break-words">
                        "{item.notes}"
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Wide desktop table */}
          <div className="hidden min-[1800px]:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b border-border/80 text-[11px] uppercase tracking-wider font-bold">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Day</th>
                  <th className="py-3 px-4">Punch In Time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Supervisor Approval</th>
                  <th className="py-3 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 font-medium">
                {staffHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      No attendance records found for this period.
                    </td>
                  </tr>
                ) : (
                  staffHistory.map((item) => {
                    const itemDate = new Date(`${item.date}T00:00:00`);
                    const dayName = itemDate.toLocaleDateString('en-IN', { weekday: 'short' });
                    const formattedDate = itemDate.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    });

                    return (
                      <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-foreground">
                          {formattedDate}
                          {item.date === todayKey && (
                            <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                              Today
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground">{dayName}</td>
                        <td className="py-3.5 px-4">
                          {item.punchInTime ? (
                            <span className="inline-flex items-center gap-1 font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                              <Clock className="w-3 h-3" />
                              {item.punchInTime}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/50 font-mono">—</span>
                          )}
                        </td>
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
                            <span className="text-muted-foreground/50 text-[11px]">N/A</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground text-xs max-w-xs break-words">
                          {item.notes || '—'}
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
    </div>
  );
}
