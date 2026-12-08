import { Appointment } from '@/contexts/AppointmentsContext';
import { TallyItem } from '@/data/mockData';

/**
 * Normalizes any salon time string (12-hour, 24-hour, range formats)
 * into a standard 'HH:mm AM/PM' format for accurate comparisons.
 * Examples:
 *  - "9:00 AM" -> "09:00 AM"
 *  - "09:00 AM" -> "09:00 AM"
 *  - "9-10 AM" -> "09:00 AM"
 *  - "13:00" -> "01:00 PM"
 *  - "01:30 PM" -> "01:30 PM"
 */
export function normalizeTimeSlot(timeStr: string | null | undefined): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();

  // Range pattern like "9-10 AM", "12-1 PM", "11-12 AM"
  const rangeMatch = trimmed.match(/^(\d{1,2})-(\d{1,2})\s*(AM|PM)$/i);
  if (rangeMatch) {
    let startHour = parseInt(rangeMatch[1], 10);
    const ampm = rangeMatch[3].toUpperCase();
    return `${startHour.toString().padStart(2, '0')}:00 ${ampm}`;
  }

  // Standard 12-hour pattern: "9:00 AM", "09:30 PM"
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    const hours = parseInt(match12[1], 10);
    const minutes = match12[2];
    const ampm = match12[3].toUpperCase();
    return `${hours.toString().padStart(2, '0')}:${minutes} ${ampm}`;
  }

  // 24-hour pattern: "09:00", "13:30", "14:00:00"
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    let hours = parseInt(match24[1], 10);
    const minutes = match24[2];
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours.toString().padStart(2, '0')}:${minutes} ${ampm}`;
  }

  return trimmed;
}

/**
 * Converts a time slot string ("10:00 AM", "02:30 PM", "14:00") into minutes from midnight (0 - 1439).
 */
export function timeStringToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null;
  const normalized = normalizeTimeSlot(timeStr);
  const match = normalized.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

/**
 * Converts minutes from midnight back into a display time string ("10:00 AM").
 */
export function minutesToTimeString(minutesFromMidnight: number): string {
  const normalized = ((minutesFromMidnight % 1440) + 1440) % 1440;
  let hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${ampm}`;
}

export interface StaffDurationConflictResult {
  hasConflict: boolean;
  conflictingAppointment?: Appointment;
  message?: string;
}

/**
 * Checks whether an appointment's updated duration causes a scheduling overlap
 * with any other active booking assigned to the same stylist on the same date.
 */
export function checkStaffDurationConflict(
  appointments: Appointment[],
  employeeId: string | null | undefined,
  date: string | null | undefined,
  startTime: string | null | undefined,
  durationMinutes: number,
  excludeAppointmentId?: string,
  servicesCatalog?: { id: string; duration?: number }[]
): StaffDurationConflictResult {
  if (!employeeId || !date || !startTime || !Array.isArray(appointments)) {
    return { hasConflict: false };
  }

  const startMin = timeStringToMinutes(startTime);
  if (startMin === null) return { hasConflict: false };
  const safeDuration = Math.max(15, Number(durationMinutes) || 30);
  const endMin = startMin + safeDuration;

  for (const apt of appointments) {
    if (!apt || apt.status === 'cancelled') continue;
    if (excludeAppointmentId && apt.id === excludeAppointmentId) continue;
    if (apt.date !== date) continue;
    if (apt.employeeId !== employeeId) continue;

    const aptStartMin = timeStringToMinutes(apt.time);
    if (aptStartMin === null) continue;

    // Calculate existing appointment duration from services catalog or default to 30 mins
    let aptDuration = Number(apt.bookedDurationMinutes) || 30;
    if (!apt.bookedDurationMinutes && servicesCatalog && Array.isArray(apt.serviceIds) && apt.serviceIds.length > 0) {
      const calcDur = apt.serviceIds.reduce((sum, sId) => {
        const s = servicesCatalog.find(item => item.id === sId);
        return sum + (Number(s?.duration) || 0);
      }, 0);
      if (calcDur > 0) aptDuration = calcDur;
    }

    const aptEndMin = aptStartMin + aptDuration;

    // Overlap condition: startMin < aptEndMin && endMin > aptStartMin
    if (startMin < aptEndMin && endMin > aptStartMin) {
      const conflictStart = minutesToTimeString(aptStartMin);
      const conflictEnd = minutesToTimeString(aptEndMin);
      const myEnd = minutesToTimeString(endMin);
      return {
        hasConflict: true,
        conflictingAppointment: apt,
        message: `Assigned stylist already has an appointment scheduled from ${conflictStart} to ${conflictEnd}. The requested services total ${safeDuration} mins (${normalizeTimeSlot(startTime)} – ${myEnd}), which overlaps with this existing booking.`
      };
    }
  }

  return { hasConflict: false };
}

/**
 * Checks if a specific staff member is booked for a specific date and time slot.
 * Only active appointments (status !== 'cancelled') create a conflict.
 * If excludeAppointmentId is provided (e.g. during rescheduling), that appointment is ignored.
 */
export function isStaffSlotBooked(
  appointments: Appointment[],
  employeeId: string | null | undefined,
  date: string | null | undefined,
  timeSlot: string | null | undefined,
  excludeAppointmentId?: string
): boolean {
  if (!employeeId || !date || !timeSlot || !Array.isArray(appointments)) return false;
  const targetTime = normalizeTimeSlot(timeSlot);
  if (!targetTime) return false;

  return appointments.some((apt) => {
    if (!apt) return false;
    if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
    if (apt.status === 'cancelled') return false;
    if (apt.date !== date) return false;
    if (apt.employeeId !== employeeId) return false;

    const aptTime = normalizeTimeSlot(apt.time);
    return aptTime === targetTime;
  });
}

/**
 * Retrieves the active appointment occupying a specific slot (if any).
 */
export function getSlotBookingInfo(
  appointments: Appointment[],
  employeeId: string | null | undefined,
  date: string | null | undefined,
  timeSlot: string | null | undefined,
  excludeAppointmentId?: string
): Appointment | undefined {
  if (!employeeId || !date || !timeSlot || !Array.isArray(appointments)) return undefined;
  const targetTime = normalizeTimeSlot(timeSlot);
  if (!targetTime) return undefined;

  return appointments.find((apt) => {
    if (!apt) return false;
    if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
    if (apt.status === 'cancelled') return false;
    if (apt.date !== date) return false;
    if (apt.employeeId !== employeeId) return false;

    const aptTime = normalizeTimeSlot(apt.time);
    return aptTime === targetTime;
  });
}

export interface AppointmentPaymentInfo {
  isPaid: boolean;
  isPartial: boolean;
  isPending: boolean;
  total: number;
  paidAmount: number;
  pendingAmount: number;
  paymentMethod?: string;
  statusText: string;
}

/**
 * Computes the unified payment state of an appointment.
 * Considers appointment.paymentStatus, appointment.paidAmount,
 * appointment.status, and associated tallyItems.
 */
export function getAppointmentPaymentInfo(
  appointment: Appointment | null | undefined,
  tallyItems?: TallyItem[]
): AppointmentPaymentInfo {
  if (!appointment) {
    return {
      isPaid: false,
      isPartial: false,
      isPending: true,
      total: 0,
      paidAmount: 0,
      pendingAmount: 0,
      paymentMethod: 'cash',
      statusText: 'Pending'
    };
  }

  const total = Math.max(0, Number(appointment.total || 0));
  if (appointment.paymentReconciliationRequired) return {
    isPaid: false, isPartial: false, isPending: true, total, paidAmount: 0,
    pendingAmount: total, statusText: 'Historical payment needs review',
  };
  // Only explicit balances or receipts linked by appointment AND branch can
  // establish payment. A completed service is not proof of payment.
  const linked = (tallyItems || []).filter(item => (appointment.shopId != null || appointment.shop_id != null) && item.appointmentId === appointment.id
    && String(item.shopId || item.shop_id) === String(appointment.shopId || appointment.shop_id)
    && item.paymentStatus === 'completed');
  const ledgerPaid = linked.reduce((sum, item) => sum + Number(item.totalCost || 0), 0);
  const paid = appointment.paidAmount !== undefined ? Math.max(0, Number(appointment.paidAmount || 0)) : ledgerPaid;
  const pending = Math.max(0, Math.round((total - paid) * 100) / 100);
  return {
    isPaid: pending === 0 && total > 0, isPartial: paid > 0 && pending > 0, isPending: paid <= 0,
    total, paidAmount: paid, pendingAmount: pending,
    paymentMethod: appointment.paymentMethod || linked[linked.length - 1]?.paymentMethod,
    statusText: pending === 0 && total > 0 ? 'Paid' : paid > 0 ? 'Partially Paid (₹' + paid + ')' : 'Pending',
  };
}
