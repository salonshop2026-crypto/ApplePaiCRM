import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type { Appointment } from '@/contexts/AppointmentsContext';

export interface AppointmentPaymentInput {
  appointmentId: string;
  amount: number;
  method: 'cash' | 'card' | 'upi' | 'pending';
  requestId: string;
  expectedPaid: number;
  upiReference?: string;
}
export interface AppointmentPaymentResult {
  appointment_id: string;
  shop_id: number;
  paid_amount: number;
  payment_status: Appointment['paymentStatus'];
  payment_method: string;
  status: Appointment['status'];
}

export async function saveAppointmentPayment(input: AppointmentPaymentInput): Promise<AppointmentPaymentResult> {
  if (!isSupabaseConfigured) throw new Error('Payments require a database connection.');
  if (!input.requestId || !input.appointmentId || !Number.isFinite(input.amount) || input.amount < 0
    || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001
    || !Number.isFinite(input.expectedPaid) || input.expectedPaid < 0
    || !['cash', 'card', 'upi', 'pending'].includes(input.method)
    || (input.method === 'pending' ? input.amount !== 0 : input.amount <= 0)) {
    throw new Error('Enter a valid payment amount and method.');
  }
  const { data, error } = await supabase.rpc('record_appointment_payment', {
    p_appointment_id: input.appointmentId, p_amount: Math.round(input.amount * 100) / 100, p_method: input.method,
    p_request_id: input.requestId, p_expected_paid: Math.round(input.expectedPaid * 100) / 100,
    p_upi_reference: input.upiReference?.trim() || null,
  });
  if (error) throw new Error(error.message || 'Payment could not be confirmed. Retry the same request after checking the connection.');
  if (!data || data.appointment_id !== input.appointmentId || !Number.isFinite(Number(data.paid_amount))) {
    throw new Error('Payment confirmation was incomplete. Refresh before collecting more money.');
  }
  return data as AppointmentPaymentResult;
}
