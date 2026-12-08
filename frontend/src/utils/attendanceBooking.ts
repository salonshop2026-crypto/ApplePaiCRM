import type { StaffAttendanceRecord } from '@/contexts/AttendanceContext';

// Only an explicitly saved absence blocks booking. The attendance screen's
// synthetic "not punched in" rows are not a leave decision.
export function isStaffMarkedAbsent(
  records: StaffAttendanceRecord[],
  staffId: string,
  date: string,
  shopId?: string | number,
): boolean {
  return records.some(record =>
    record.status === 'ABSENT' &&
    record.date === date &&
    String(record.staffId) === String(staffId) &&
    (shopId == null || String(record.shopId) === String(shopId))
  );
}
