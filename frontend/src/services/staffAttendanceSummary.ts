import type { StaffAttendanceRecord } from '@/contexts/AttendanceContext';

export function summarizeStaffAttendance(
  history: StaffAttendanceRecord[],
  staffId: string,
  shopId: number,
) {
  const ownRecords = history.filter(record =>
    record.staffId === staffId && record.shopId === shopId,
  );
  const presentCount = ownRecords.filter(record => record.status === 'PRESENT' && record.isApproved).length;
  const pendingApprovalCount = ownRecords.filter(record => record.status === 'PRESENT' && !record.isApproved).length;
  const absentCount = ownRecords.filter(record => record.status === 'ABSENT').length;
  const rate = presentCount + absentCount > 0
    ? Math.round((presentCount / (presentCount + absentCount)) * 100)
    : 0;

  return { presentCount, pendingApprovalCount, absentCount, rate };
}
