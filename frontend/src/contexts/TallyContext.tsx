import {writeBrowserCache} from '@/services/browserCache';
import {readAllRows} from '@/services/paginatedRead';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { PaymentStatus, TallyItem } from '@/data/mockData';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, getActiveShopIdSync, subscribeToActiveShop, reportPersistenceError, toDatabaseTime, toDisplayTime } from '@/services/salonDataService';
import { useAppointments } from '@/contexts/AppointmentsContext';
import { saveAppointmentPayment, type AppointmentPaymentInput, type AppointmentPaymentResult } from '@/services/appointmentPayments';

export type PaymentMethod = 'cash' | 'card' | 'upi';
interface TallyRow {
  id: string; appointment_id?: string; entry_date: string; entry_time: string; customer_name: string;
  customer_phone?: string; staff_name?: string; services?: TallyItem['services']; total_cost?: number | string;
  payment_method: TallyItem['paymentMethod']; payment_status: TallyItem['paymentStatus']; payment_date?: string;
  upi_transaction_id?: string; shop_id?: string | number;
}
interface TallyContextType {
  tallyItems: TallyItem[];
  addTallyItem: (item: Omit<TallyItem, 'id' | 'paymentDate'>) => Promise<TallyItem>;
  updatePaymentStatus: (id: string, status: PaymentStatus, upiTransactionId?: string) => Promise<void>;
  collectAppointmentPayment: (input: AppointmentPaymentInput) => Promise<AppointmentPaymentResult>;
  reconcileAppointmentPayment: (appointmentId: string, receiptIds: string[], note: string, requestId: string) => Promise<void>;
}
const TallyContext = createContext<TallyContextType | undefined>(undefined);
const mapRow = (row: TallyRow): TallyItem => ({
  id: row.id, appointmentId: row.appointment_id, date: row.entry_date, time: toDisplayTime(row.entry_time),
  customerName: row.customer_name, customerPhone: row.customer_phone || '', staffName: row.staff_name || '',
  services: Array.isArray(row.services) ? row.services : [], totalCost: Number(row.total_cost || 0), paymentMethod: row.payment_method,
  paymentStatus: row.payment_status, paymentDate: row.payment_date || '', upiTransactionId: row.upi_transaction_id,
  shopId: String(row.shop_id),
});
export const TallyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tallyItems, setTallyItems] = useState<TallyItem[]>(() => []);
  const [activeShopId, setActiveShopId] = useState(getActiveShopIdSync);
  const { appointments, applyPaymentResult } = useAppointments();
  const settlingRequests = useRef(new Map<string, string>());
  const loadVersion = useRef(0);
  useEffect(() => subscribeToActiveShop(shop => {
    setActiveShopId(currentShop => {
      if (currentShop === shop) return currentShop;
      ++loadVersion.current;
      setTallyItems([]);
      return shop;
    });
  }), []);
  const loadTally = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const request = ++loadVersion.current;
    const { data, error } = await readAllRows<TallyRow>(supabase.from('tally_items').select('*',{count:'exact'}).eq('shop_id', activeShopId).order('created_at', { ascending: false }).order('id'));
    if (error) throw error;
    if (getActiveShopIdSync() !== activeShopId || request !== loadVersion.current) return;
    const rows = (data || []).map(mapRow);
    setTallyItems(rows);
    writeBrowserCache('saloniq_tally', JSON.stringify(rows));
  }, [activeShopId]);
  useEffect(() => {
    let active = true;
    const reload = () => { if (active) void loadTally().catch(error => reportPersistenceError('tally.load', error)); };
    reload();
    window.addEventListener('focus', reload);
    const interval = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 60_000);
    const channel = isSupabaseConfigured ? supabase.channel('tally-payments-' + activeShopId).on('postgres_changes', {
      event: '*', schema: 'public', table: 'tally_items', filter: 'shop_id=eq.' + activeShopId,
    }, reload).subscribe() : null;
    return () => { active = false; ++loadVersion.current; window.removeEventListener('focus', reload); clearInterval(interval); if (channel) void supabase.removeChannel(channel); };
  }, [activeShopId, loadTally]);

  const collectAppointmentPayment = async (input: AppointmentPaymentInput) => {
    const appointment = appointments.find(item => item.id === input.appointmentId);
    if (!appointment || Number(appointment.shopId) !== activeShopId) throw new Error('Refresh the appointment for the selected branch.');
    if (appointment.paymentReconciliationRequired) throw new Error('Historical payment needs administrator reconciliation before collecting another payment.');
    const result = await saveAppointmentPayment(input);
    applyPaymentResult(result.appointment_id, Number(result.shop_id), Number(result.paid_amount), result.payment_status, result.payment_method, result.status);
    // The receipt is committed already. A failed refresh must not claim that
    // collection failed; the stable request ID still protects a subsequent retry.
    try { await loadTally(); } catch (error) { reportPersistenceError('tally.refreshAfterPayment', error); }
    return result;
  };

  const addTallyItem = async (item: Omit<TallyItem, 'id' | 'paymentDate'>): Promise<TallyItem> => {
    if (!isSupabaseConfigured) throw new Error('Billing requires a database connection.');
    if (item.appointmentId) throw new Error('Use the appointment payment operation for linked receipts.');
    const shopId = activeShopId;
    const entry = { ...item, id: createId(), shopId: String(shopId), paymentDate: new Date().toISOString() };
    const { data, error } = await supabase.from('tally_items').insert({
      id: entry.id, shop_id: shopId, entry_date: entry.date, entry_time: toDatabaseTime(entry.time),
      customer_name: entry.customerName, customer_phone: entry.customerPhone || null, staff_name: entry.staffName || null,
      services: entry.services, total_cost: entry.totalCost, payment_method: entry.paymentMethod,
      payment_status: entry.paymentStatus, payment_date: entry.paymentDate, upi_transaction_id: entry.upiTransactionId || null,
    }).select('*').single();
    if (error) throw error;
    const persisted = mapRow(data);
    if (getActiveShopIdSync() === shopId) setTallyItems(prev => [...prev, persisted]);
    return persisted;
  };

  const updatePaymentStatus = async (id: string, status: PaymentStatus, upiTransactionId?: string) => {
    const bill = tallyItems.find(item => item.id === id && Number(item.shopId) === activeShopId);
    if (!bill) throw new Error('Billing record not found for this branch.');
    if (bill.appointmentId) {
      if (status !== 'completed' || bill.paymentStatus !== 'pending') throw new Error('Posted receipts cannot be edited.');
      const appointment = appointments.find(item => item.id === bill.appointmentId);
      if (!appointment) throw new Error('Load the linked appointment before settling this bill.');
      const requestId = settlingRequests.current.get(id) || createId();
      settlingRequests.current.set(id, requestId);
      await collectAppointmentPayment({ appointmentId: appointment.id, amount: bill.totalCost,
        method: bill.paymentMethod, requestId, expectedPaid: Number(appointment.paidAmount || 0), upiReference: upiTransactionId });
      settlingRequests.current.delete(id);
      return;
    }
    throw new Error('This historical bill is not linked to an appointment. Reconcile the original appointment before collecting money.');
  };
  const reconcileAppointmentPayment: TallyContextType['reconcileAppointmentPayment'] = async (appointmentId, receiptIds, note, requestId) => {
    const { data, error } = await supabase.rpc('reconcile_appointment_payment', {
      p_appointment_id: appointmentId, p_receipt_ids: receiptIds, p_note: note, p_request_id: requestId,
    });
    if (error) throw new Error(error.message);
    if (!data || data.appointment_id !== appointmentId) throw new Error('Review was not confirmed.');
    applyPaymentResult(data.appointment_id, Number(data.shop_id), Number(data.paid_amount), data.payment_status, data.payment_method, data.status);
    try { await loadTally(); } catch (error) { reportPersistenceError('tally.refreshAfterReview', error); }
  };
  return <TallyContext.Provider value={{ tallyItems: tallyItems.filter(item => Number(item.shopId) === activeShopId),
    addTallyItem, updatePaymentStatus, collectAppointmentPayment, reconcileAppointmentPayment }}>{children}</TallyContext.Provider>;
};
export const useTally = () => {
  const context = useContext(TallyContext);
  if (!context) throw new Error('useTally must be used within a TallyProvider');
  return context;
};
