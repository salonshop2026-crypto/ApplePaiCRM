import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useStaff } from '@/contexts/StaffContext';
import { createId, getActiveShopIdSync, subscribeToActiveShop, reportPersistenceError } from '@/services/salonDataService';
import { toast } from 'sonner';

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'PENDING';

export interface StaffAttendanceRecord {
  id: string;
  staffId: string;
  staffName: string;
  shopId: number;
  shopName: string;
  date: string; // YYYY-MM-DD
  punchInTime?: string; // e.g. "09:30 AM"
  status: AttendanceStatus;
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: string; // ISO timestamp
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface AttendanceContextType {
  records: StaffAttendanceRecord[];
  loading: boolean;
  activeShopId: number;
  markPresent: (staffId: string, shopId: number, punchTime?: string, notes?: string) => Promise<{ success: boolean; message?: string }>;
  approveAttendance: (attendanceId: string, approverName: string) => Promise<{ success: boolean; message?: string }>;
  approveAllPresent: (date: string, shopId?: number, approverName?: string) => Promise<{ success: boolean; count: number; message?: string }>;
  manualOverrideStatus: (staffId: string, date: string, status: AttendanceStatus, approverName: string, notes?: string) => Promise<{ success: boolean }>;
  getDailyAttendance: (date: string, shopId?: number) => StaffAttendanceRecord[];
  getMonthlyAttendance: (year: number, month: number, shopId?: number) => Record<string, StaffAttendanceRecord[]>;
  getStaffHistory: (staffId: string, limitDays?: number) => StaffAttendanceRecord[];
  refreshAttendance: () => Promise<void>;
}

const AttendanceContext = createContext<AttendanceContextType | undefined>(undefined);

const STORAGE_KEY = 'saloniq_staff_attendance';

export const formatLocalDateKey = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatLocalTimeAmPm = (d: Date = new Date()): string => {
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
};

export const getShopNameById = (shopId: number | string): string => {
  const idStr = String(shopId);
  return `Branch #${idStr}`;
};

// Attendance is loaded from the saved database records.
export function AttendanceProvider({ children }: { children: ReactNode }) {
  const { employees } = useStaff();
  const [activeShopId, setActiveShopId] = useState<number>(() => getActiveShopIdSync());
  const [loading, setLoading] = useState<boolean>(true);

  // Never substitute sample attendance for saved records.
  const [records, setRecords] = useState<StaffAttendanceRecord[]>(() => []);

  // Keep records synchronized with localStorage
  const saveRecordsLocally = useCallback((newRecords: StaffAttendanceRecord[]) => {
    setRecords(newRecords);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newRecords));
      } catch (err) {
        console.warn('[AttendanceContext] Failed writing attendance to localStorage:', err);
      }
    }
  }, []);

  // Sync active shop transitions
  useEffect(() => {
    return subscribeToActiveShop((newId) => {
      setRecords([]);
      setLoading(true);
      setActiveShopId(newId);
    });
  }, []);

  // Fetch from Supabase if configured
  const refreshAttendance = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('staff_attendance')
        .select('*')
        .eq('shop_id', activeShopId)
        .order('date', { ascending: false });

      if (error) {
        // If table does not exist yet or permissions issue, gracefully retain local state
        reportPersistenceError('public.staff_attendance:select', error);
      } else if (data) {
        const mapped: StaffAttendanceRecord[] = data.map((r) => ({
          id: String(r.id),
          staffId: String(r.staff_id),
          staffName: String(r.staff_name),
          shopId: Number(r.shop_id),
          shopName: String(r.shop_name || getShopNameById(r.shop_id)),
          date: String(r.date),
          punchInTime: r.punch_in_time || undefined,
          status: (r.status as AttendanceStatus) || 'PENDING',
          isApproved: Boolean(r.is_approved),
          approvedBy: r.approved_by || undefined,
          approvedAt: r.approved_at || undefined,
          notes: r.notes || undefined,
          createdAt: r.created_at || undefined,
          updatedAt: r.updated_at || undefined,
        }));

        saveRecordsLocally(mapped);
      }
    } catch (err) {
      console.warn('[AttendanceContext] Supabase fetch error, maintaining local state:', err);
    } finally {
      setLoading(false);
    }
  }, [activeShopId, saveRecordsLocally]);

  useEffect(() => {
    void refreshAttendance();
    return subscribeTableRefresh(['staff_attendance'],refreshAttendance,{ pollIntervalMs: 60_000 });
  }, [refreshAttendance]);

  // Mark Present (Staff punch in for today)
  const markPresent = useCallback(async (
    staffId: string,
    shopId: number,
    punchTime?: string,
    notes?: string
  ): Promise<{ success: boolean; message?: string }> => {
    const today = formatLocalDateKey(new Date());
    const finalPunchTime = punchTime || formatLocalTimeAmPm(new Date());

    // Resolve staff details
    const matchedStaff = employees.find(e => String(e.id) === String(staffId));
    const finalStaffName = matchedStaff?.name || 'Staff Member';
    const finalShopId = Number(shopId || matchedStaff?.shopId || activeShopId || 1);
    const finalShopName = getShopNameById(finalShopId);

    // Check if already punched in today
    const existing = records.find(r => String(r.staffId) === String(staffId) && r.date === today);
    if (existing && existing.status === 'PRESENT') {
      return { success: false, message: `Attendance already marked for today at ${existing.punchInTime || 'earlier'}.` };
    }

    const newRecord: StaffAttendanceRecord = {
      id: existing ? existing.id : createId(),
      staffId: String(staffId),
      staffName: finalStaffName,
      shopId: finalShopId,
      shopName: finalShopName,
      date: today,
      punchInTime: finalPunchTime,
      status: 'PRESENT',
      isApproved: false,
      notes: notes?.trim() || undefined,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Update state & storage immediately
    const updated = [newRecord, ...records.filter(r => !(String(r.staffId) === String(staffId) && r.date === today))];
    saveRecordsLocally(updated);

    // Synchronize to Supabase in background
    if (isSupabaseConfigured) {
      try {
        const payload = {
          id: newRecord.id,
          staff_id: newRecord.staffId,
          staff_name: newRecord.staffName,
          shop_id: newRecord.shopId,
          shop_name: newRecord.shopName,
          date: newRecord.date,
          punch_in_time: newRecord.punchInTime,
          status: newRecord.status,
          is_approved: newRecord.isApproved,
          notes: newRecord.notes,
          updated_at: newRecord.updatedAt
        };

        const { error } = await supabase
          .from('staff_attendance')
          .upsert(payload, { onConflict: 'staff_id,date' });

        if (error) {
          reportPersistenceError('public.staff_attendance:upsert', error);
          await refreshAttendance();
          throw new Error(error.message || 'Attendance was not saved.');
        }
      } catch (err) {
        await refreshAttendance();
        throw err instanceof Error ? err : new Error('Attendance was not saved.');
      }
    }

    toast.success(`Punch-in recorded at ${finalPunchTime}. Pending manager approval.`);
    return { success: true, message: `Punch-in recorded at ${finalPunchTime}.` };
  }, [employees, activeShopId, records, saveRecordsLocally, refreshAttendance]);

  // Approve single attendance record
  const approveAttendance = useCallback(async (
    attendanceId: string,
    approverName: string
  ): Promise<{ success: boolean; message?: string }> => {
    const target = records.find(r => r.id === attendanceId);
    if (!target) {
      return { success: false, message: 'Record not found.' };
    }

    const approvedRecord: StaffAttendanceRecord = {
      ...target,
      isApproved: true,
      approvedBy: approverName || 'Admin / Manager',
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updated = records.map(r => r.id === attendanceId ? approvedRecord : r);
    saveRecordsLocally(updated);

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('staff_attendance')
          .update({
            is_approved: true,
            approved_by: approvedRecord.approvedBy,
            approved_at: approvedRecord.approvedAt,
            updated_at: approvedRecord.updatedAt
          })
          .eq('id', attendanceId);

        if (error) {
          reportPersistenceError('public.staff_attendance:update_approve', error);
          await refreshAttendance();
          throw new Error(error.message || 'Attendance approval was not saved.');
        }
      } catch (err) {
        await refreshAttendance();
        throw err instanceof Error ? err : new Error('Attendance approval was not saved.');
      }
    }

    toast.success(`Attendance approved for ${target.staffName}.`);
    return { success: true };
  }, [records, saveRecordsLocally, refreshAttendance]);

  // Batch approve all present for a date and shop
  const approveAllPresent = useCallback(async (
    date: string,
    shopId?: number,
    approverName?: string
  ): Promise<{ success: boolean; count: number; message?: string }> => {
    const finalApprover = approverName || 'Admin / Manager';
    const nowIso = new Date().toISOString();

    let count = 0;
    const updated = records.map(r => {
      const matchShop = !shopId || shopId === 0 || Number(r.shopId) === Number(shopId);
      if (r.date === date && matchShop && r.status === 'PRESENT' && !r.isApproved) {
        count++;
        return {
          ...r,
          isApproved: true,
          approvedBy: finalApprover,
          approvedAt: nowIso,
          updatedAt: nowIso
        };
      }
      return r;
    });

    if (count === 0) {
      return { success: true, count: 0, message: 'No unapproved present records found for this date.' };
    }

    saveRecordsLocally(updated);

    if (isSupabaseConfigured) {
      try {
        let query = supabase
          .from('staff_attendance')
          .update({
            is_approved: true,
            approved_by: finalApprover,
            approved_at: nowIso,
            updated_at: nowIso
          })
          .eq('date', date)
          .eq('status', 'PRESENT')
          .eq('is_approved', false);

        if (shopId && shopId > 0) {
          query = query.eq('shop_id', shopId);
        }

        const { error } = await query;
        if (error) {
          reportPersistenceError('public.staff_attendance:batch_approve', error);
          await refreshAttendance();
          throw new Error(error.message || 'Attendance approvals were not saved.');
        }
      } catch (err) {
        await refreshAttendance();
        throw err instanceof Error ? err : new Error('Attendance approvals were not saved.');
      }
    }

    toast.success(`Successfully approved ${count} staff attendance record(s).`);
    return { success: true, count };
  }, [records, saveRecordsLocally, refreshAttendance]);

  // Manual override (e.g. Manager manually marks Present or Absent)
  const manualOverrideStatus = useCallback(async (
    staffId: string,
    date: string,
    status: AttendanceStatus,
    approverName: string,
    notes?: string
  ): Promise<{ success: boolean }> => {
    const matchedStaff = employees.find(e => String(e.id) === String(staffId));
    const sName = matchedStaff?.name || 'Staff Member';
    const shId = Number(matchedStaff?.shopId || activeShopId || 1);
    const shName = getShopNameById(shId);

    const existing = records.find(r => String(r.staffId) === String(staffId) && r.date === date);

    const record: StaffAttendanceRecord = {
      id: existing ? existing.id : createId(),
      staffId: String(staffId),
      staffName: sName,
      shopId: shId,
      shopName: shName,
      date,
      punchInTime: status === 'PRESENT' ? (existing?.punchInTime || formatLocalTimeAmPm(new Date())) : undefined,
      status,
      isApproved: true,
      approvedBy: approverName,
      approvedAt: new Date().toISOString(),
      notes: notes?.trim() || (status === 'ABSENT' ? 'Marked absent by manager' : 'Manual manager entry'),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updated = [record, ...records.filter(r => !(String(r.staffId) === String(staffId) && r.date === date))];
    saveRecordsLocally(updated);

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('staff_attendance')
          .upsert({
            id: record.id,
            staff_id: record.staffId,
            staff_name: record.staffName,
            shop_id: record.shopId,
            shop_name: record.shopName,
            date: record.date,
            punch_in_time: record.punchInTime,
            status: record.status,
            is_approved: record.isApproved,
            approved_by: record.approvedBy,
            approved_at: record.approvedAt,
            notes: record.notes,
            updated_at: record.updatedAt
          }, { onConflict: 'staff_id,date' });
        if (error) {
          reportPersistenceError('public.staff_attendance:manual_override', error);
          await refreshAttendance();
          throw new Error(error.message || 'Attendance status was not saved.');
        }
      } catch (err) {
        await refreshAttendance();
        throw err instanceof Error ? err : new Error('Attendance status was not saved.');
      }
    }

    toast.success(`Updated ${sName} status to ${status}.`);
    return { success: true };
  }, [employees, activeShopId, records, saveRecordsLocally, refreshAttendance]);

  // Synthesize daily attendance with Auto-Absent heuristic
  const getDailyAttendance = useCallback((
    targetDate: string,
    shopId?: number
  ): StaffAttendanceRecord[] => {
    const today = formatLocalDateKey(new Date());
    const currentHour = new Date().getHours();

    // Relevant employees for the specified shop (or all active if 0/undefined)
    const targetEmployees = employees.filter(e => {
      if (!shopId || shopId === 0) return true;
      return Number(e.shopId || 1) === Number(shopId);
    });

    return targetEmployees.map(emp => {
      const empId = String(emp.id);
      const existing = records.find(r => String(r.staffId) === empId && r.date === targetDate);

      if (existing) {
        return existing;
      }

      // Auto-Absent Heuristic:
      // If date is in the past: treat status as ABSENT
      if (targetDate < today) {
        return {
          id: `auto-absent-${empId}-${targetDate}`,
          staffId: empId,
          staffName: emp.name,
          shopId: Number(emp.shopId || 1),
          shopName: getShopNameById(emp.shopId || 1),
          date: targetDate,
          punchInTime: undefined,
          status: 'ABSENT',
          isApproved: true,
          approvedBy: 'System (Auto-Absent)',
          notes: 'Auto-Absent: No punch-in recorded by end of day'
        };
      }

      // If date is today:
      if (targetDate === today) {
        if (currentHour >= 20) {
          // After 8:00 PM salon closing
          return {
            id: `auto-absent-${empId}-${targetDate}`,
            staffId: empId,
            staffName: emp.name,
            shopId: Number(emp.shopId || 1),
            shopName: getShopNameById(emp.shopId || 1),
            date: targetDate,
            punchInTime: undefined,
            status: 'ABSENT',
            isApproved: true,
            approvedBy: 'System (Auto-Absent)',
            notes: 'Auto-Absent: No punch-in recorded by salon closing'
          };
        } else {
          // During operational hours
          return {
            id: `pending-${empId}-${targetDate}`,
            staffId: empId,
            staffName: emp.name,
            shopId: Number(emp.shopId || 1),
            shopName: getShopNameById(emp.shopId || 1),
            date: targetDate,
            punchInTime: undefined,
            status: 'PENDING',
            isApproved: false,
            notes: 'Not punched in yet today'
          };
        }
      }

      // Future date
      return {
        id: `future-${empId}-${targetDate}`,
        staffId: empId,
        staffName: emp.name,
        shopId: Number(emp.shopId || 1),
        shopName: getShopNameById(emp.shopId || 1),
        date: targetDate,
        punchInTime: undefined,
        status: 'PENDING',
        isApproved: false,
        notes: 'Upcoming schedule'
      };
    });
  }, [employees, records]);

  // Monthly attendance mapping (Date -> List of staff records)
  const getMonthlyAttendance = useCallback((
    year: number,
    month: number,
    shopId?: number
  ): Record<string, StaffAttendanceRecord[]> => {
    const daysInMonth = new Date(year, month, 0).getDate();
    const result: Record<string, StaffAttendanceRecord[]> = {};

    const monthStr = String(month).padStart(2, '0');
    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = String(day).padStart(2, '0');
      const dateKey = `${year}-${monthStr}-${dayStr}`;
      result[dateKey] = getDailyAttendance(dateKey, shopId);
    }

    return result;
  }, [getDailyAttendance]);

  // 30-day chronological history for a specific staff member
  const getStaffHistory = useCallback((
    staffId: string,
    limitDays: number = 30
  ): StaffAttendanceRecord[] => {
    const matchedStaff = employees.find(e => String(e.id) === String(staffId));
    const sName = matchedStaff?.name || 'Staff Member';
    const sShopId = Number(matchedStaff?.shopId || 1);
    const sShopName = getShopNameById(sShopId);

    const now = new Date();
    const history: StaffAttendanceRecord[] = [];

    for (let i = 0; i < limitDays; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateKey = formatLocalDateKey(d);

      const existing = records.find(r => String(r.staffId) === String(staffId) && r.shopId === sShopId && r.date === dateKey);
      if (existing) {
        history.push(existing);
      } else {
        const todayKey = formatLocalDateKey(now);
        if (dateKey < todayKey) {
          history.push({
            id: `hist-absent-${staffId}-${dateKey}`,
            staffId,
            staffName: sName,
            shopId: sShopId,
            shopName: sShopName,
            date: dateKey,
            status: 'ABSENT',
            isApproved: true,
            approvedBy: 'System (Auto-Absent)',
            notes: 'No punch-in recorded'
          });
        } else {
          history.push({
            id: `hist-pending-${staffId}-${dateKey}`,
            staffId,
            staffName: sName,
            shopId: sShopId,
            shopName: sShopName,
            date: dateKey,
            status: 'PENDING',
            isApproved: false,
            notes: 'Awaiting punch-in'
          });
        }
      }
    }

    return history;
  }, [employees, records]);

  const value = useMemo(() => ({
    records,
    loading,
    activeShopId,
    markPresent,
    approveAttendance,
    approveAllPresent,
    manualOverrideStatus,
    getDailyAttendance,
    getMonthlyAttendance,
    getStaffHistory,
    refreshAttendance
  }), [
    records,
    loading,
    activeShopId,
    markPresent,
    approveAttendance,
    approveAllPresent,
    manualOverrideStatus,
    getDailyAttendance,
    getMonthlyAttendance,
    getStaffHistory,
    refreshAttendance
  ]);

  return (
    <AttendanceContext.Provider value={value}>
      {children}
    </AttendanceContext.Provider>
  );
}

export function useAttendance(): AttendanceContextType {
  const context = useContext(AttendanceContext);
  if (!context) {
    throw new Error('useAttendance must be used within an AttendanceProvider');
  }
  return context;
}
