import {writeBrowserCache} from '@/services/browserCache';
import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import {readAllRows} from '@/services/paginatedRead';
import { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getPortalCachedUser } from '@/lib/portalAuthStorage';
import { 
  createId, 
  getActiveShopId, 
  getActiveShopIdSync, 
  subscribeToActiveShop, 
  isUuid, 
  reportPersistenceError, 
  toDatabaseTime, 
  toDisplayTime,
  getTrustedStaffId,
  getTrustedStaffName,
  isStaffUser,
  isManagerShopLocked
} from '@/services/salonDataService';

export interface AppointmentMaterialUsage {
  source?: 'available' | 'in_use';
  id: string;
  appointmentId: string;
  materialId: string;
  materialName: string;
  category: string;
  sku?: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  recordedBy?: string;
  recordedAt: string;
  updatedAt?: string;
}

export type BookingMode = 'offline' | 'online' | 'scheduled';

export function getAppointmentBookingMode(apt: Partial<Appointment> | undefined | null): BookingMode {
  if (!apt) return 'offline';
  if (apt.bookingMode === 'offline' || apt.bookingMode === 'online' || apt.bookingMode === 'scheduled') {
    return apt.bookingMode;
  }
  const notesLower = String(apt.notes || '').toLowerCase();
  if (notesLower.includes('public booking') || notesLower.includes('public appointment')) {
    return 'online';
  }
  if (notesLower.includes('next visit') || notesLower.includes('next appointment')) {
    return 'scheduled';
  }
  return 'offline';
}

export interface Appointment {
  id: string;
  customerId: string;
  employeeId: string;
  serviceIds: string[];
  date: string;
  time: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  total: number;
  originalTotal?: number;
  priceAdjustmentReason?: string;
  notes: string;
  materialsUsed?: AppointmentMaterialUsage[];
  bookedDurationMinutes?: number;
  materialsRevision?: number;
  materialsReviewRequired?: boolean;
  createdAt?: string;
  paymentStatus?: 'pending' | 'completed' | 'partial';
  paidAmount?: number;
  paymentMethod?: string;
  paymentReconciliationRequired?: boolean;
  bookingMode?: BookingMode;
  shopId?: string;
  shop_id?: string | number;
  employeeName?: string;
  customerName?: string;
  customer?: string;
  phone?: string;
  serviceName?: string;
  serviceNames?: string[];
  service?: string;
}

interface AppointmentRow {
  booked_duration_minutes?: number;
  materials_used?: AppointmentMaterialUsage[]; materials_revision?: number; materials_review_required?: boolean;
  payment_status?: Appointment['paymentStatus']; paid_amount?: number | string; payment_method?: string;
  payment_reconciliation_required?: boolean;
  id: string; customer_id?: string; customer_name?: string; customer_phone?: string;
  staff_member_id?: string; employee_id?: string; employee_name?: string;
  service_ids?: Array<string | number>; appointment_date: string;
  appointment_time: string; status: Appointment['status'] | 'in_progress'; total?: number | string;
  notes?: string; booking_mode?: BookingMode; shop_id?: string | number;
  original_total?: number | string | null; price_adjustment_reason?: string | null;
}

interface ServiceNameRow { id: string | number; service_name: string }

interface AppointmentsContextType {
  appointments: Appointment[];
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  addAppointment: (appointment: Appointment) => Promise<Appointment>;
  updateAppointment: (id: string, updates: Partial<Appointment>) => Promise<void>;
  adjustFinalPrice: (id: string, finalTotal: number, expectedTotal: number, reason?: string) => Promise<void>;
  applyPaymentResult: (id: string, shopId: number, paid: number, paymentStatus: Appointment['paymentStatus'], method: string, status: Appointment['status']) => void;
}

const AppointmentsContext = createContext<AppointmentsContextType | undefined>(undefined);

export function AppointmentsProvider({ children }: { children: ReactNode }) {
  const [appointments, setAppointments] = useState<Appointment[]>(() => []);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [activeShopId, setActiveShopIdState] = useState<number>(() => getActiveShopIdSync());

  useEffect(() => {
    return subscribeToActiveShop((newShopId) => {
      setActiveShopIdState(newShopId);
    });
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;
    let requestVersion = 0;
    const loadAppointments = async () => {
      const request = ++requestVersion;
      try {
        const isStaff = isStaffUser();
        const trustedStaffId = getTrustedStaffId();
        const trustedStaffName = getTrustedStaffName();

        const makeQuery = () => {
          let query = supabase.from('appointments').select('*',{count:'exact'})
            .eq('shop_id', activeShopId)
            .order('appointment_date', { ascending: false })
            .order('appointment_time', { ascending: true }).order('id');
          if (isStaff && trustedStaffId) {
            query = query.or(`staff_member_id.eq.${trustedStaffId},employee_id.eq.${trustedStaffId}${trustedStaffName ? `,employee_name.eq.${trustedStaffName}` : ''}`);
          }
          return query;
        };
        const { data, error } = await readAllRows<AppointmentRow>(makeQuery());
        if (error) throw error;
        if (!active || request !== requestVersion) return;
        const localSaved: Appointment[] = JSON.parse(localStorage.getItem('saloniq_appointments') || '[]');
        const fetched = (data || []).map((row: AppointmentRow) => {
          const existing = localSaved.find((a) => a.id === row.id);
          return {
            id: row.id,
            customerId: row.customer_id || '',
            customerName: row.customer_name || existing?.customerName,
            phone: row.customer_phone || existing?.phone,
            employeeId: row.staff_member_id || row.employee_id || row.employee_name || '',
            serviceIds: (row.service_ids || []).map(String),
            date: row.appointment_date,
            time: toDisplayTime(row.appointment_time),
            status: row.status === 'in_progress' ? 'scheduled' : row.status,
            total: Number(row.total || 0),
            originalTotal: row.original_total == null ? undefined : Number(row.original_total),
            priceAdjustmentReason: row.price_adjustment_reason || undefined,
            notes: row.notes || '',
            materialsUsed: row.materials_review_required && !row.materials_used?.length ? existing?.materialsUsed || [] : row.materials_used || [],
            bookedDurationMinutes: Number(row.booked_duration_minutes || 30),
            materialsRevision: Number(row.materials_revision || 0),
            materialsReviewRequired: row.materials_review_required !== false,
            paymentStatus: row.payment_status || 'pending',
            paidAmount: Number(row.paid_amount || 0),
            paymentMethod: row.payment_method,
            paymentReconciliationRequired: row.payment_reconciliation_required !== false,
            bookingMode: existing?.bookingMode || row.booking_mode || getAppointmentBookingMode(existing || { notes: row.notes }),
            shopId: row.shop_id ? String(row.shop_id) : (existing?.shopId || String(activeShopId)),
          };
        });
        setAppointments(fetched);
        writeBrowserCache('saloniq_appointments', JSON.stringify(fetched));
      } catch (error) {
        reportPersistenceError('appointments.load', error);
      }
    };
    void loadAppointments();

    // Quiet background resync also catches changes missed while the PWA slept.
    const unsubscribe = subscribeTableRefresh(
      ['appointments'], loadAppointments, { pollIntervalMs: 60_000 },
    );

    // 2. Local window event listener for instant same-browser appointment creation and cancellation
    const handleAppointmentCreated = () => {
      void loadAppointments();
    };
    const handleAppointmentCancelled = () => {
      void loadAppointments();
    };
    window.addEventListener('saloniq_appointment_created', handleAppointmentCreated);
    window.addEventListener('saloniq_appointment_cancelled', handleAppointmentCancelled);
    window.addEventListener('saloniq_appointment_updated', handleAppointmentCreated);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('saloniq_appointment_created', handleAppointmentCreated);
      window.removeEventListener('saloniq_appointment_cancelled', handleAppointmentCancelled);
      window.removeEventListener('saloniq_appointment_updated', handleAppointmentCreated);
    };
  }, [activeShopId]);

  const addAppointment = async (newAppointment: Appointment): Promise<Appointment> => {
    if(!isSupabaseConfigured)throw new Error('Booking requires a database connection.');
    const isStaff = isStaffUser();
    const isManager = isManagerShopLocked();
    const trustedStaffId = getTrustedStaffId();
    const targetShopId = newAppointment.shopId || String(activeShopId);
    const safeEmployeeId = isStaff ? (trustedStaffId || newAppointment.employeeId) : newAppointment.employeeId;

    // Cross-shop customer relationship validation
    // Admin has global operational access across all shops and can book any client.
    // For Staff and Manager, restrict cross-shop booking if customer belongs to another branch.
    if ((isStaff || isManager) && newAppointment.customerId) {
      try {
        const storedCustomers = typeof window !== 'undefined' ? localStorage.getItem('saloniq_customers') : null;
        if (storedCustomers) {
          const parsed: Array<{ id: string; shopId?: string }> = JSON.parse(storedCustomers);
          const matchedCust = parsed.find((c) => c.id === newAppointment.customerId);
          if (matchedCust && matchedCust.shopId && String(matchedCust.shopId) !== String(targetShopId)) {
            console.error('[Security Violation] Cannot link customer from shop', matchedCust.shopId, 'to appointment in shop', targetShopId);
            throw new Error(`Unauthorized: Customer belongs to branch ${matchedCust.shopId}, but appointment is in branch ${targetShopId}`);
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('Unauthorized')) {
          throw err;
        }
      }
    }

    const appointment: Appointment = { 
      ...newAppointment, 
      id: isUuid(newAppointment.id) ? newAppointment.id : createId(),
      createdAt: newAppointment.createdAt || new Date().toISOString(),
      bookingMode: newAppointment.bookingMode || 'offline',
      shopId: String(targetShopId),
      employeeId: safeEmployeeId,
      customerName: newAppointment.customerName,
      phone: newAppointment.phone,
      employeeName: newAppointment.employeeName
    };

    if (isSupabaseConfigured && supabase) {
      const shopIdNum = Number(targetShopId) || (await getActiveShopId());

      // Safely resolve customer UUID, service names, and staff UUID from database
      const [{ data: customer }, { data: dbServices }, { data: staffMember }] = await Promise.all([
        isUuid(appointment.customerId)
          ? supabase.from('customers').select('id, name, phone, shop_id').eq('id', appointment.customerId).eq('shop_id',shopIdNum).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.from('services').select('id, service_name, total_price').eq('shop_id',shopIdNum).in('id', appointment.serviceIds.map(Number).filter(Number.isFinite)),
        isUuid(appointment.employeeId)
          ? supabase.from('staff_members').select('id, name').eq('id', appointment.employeeId).eq('shop_id',shopIdNum).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      // If customerId is not a UUID, check if a customer with the appointment's phone already exists in the database
      let validCustomerId: string | null = (customer && String(customer.shop_id) === String(shopIdNum))
        ? customer.id
        : null;

      if (!validCustomerId && appointment.phone) {
        try {
          const cleanPhone = appointment.phone.replace(/\D/g, '');
          const normPhone = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone;
          const { data: matchedCust } = await supabase
            .from('customers')
            .select('id, name, phone, shop_id')
            .eq('shop_id',shopIdNum)
            .or(`phone.eq.${appointment.phone},phone.ilike.%${normPhone}%`)
            .maybeSingle();
          if (matchedCust?.id && isUuid(matchedCust.id)) {
            validCustomerId = matchedCust.id;
          }
        } catch {
          // best-effort lookup
        }
      }

      const resolvedServiceNames = appointment.serviceIds.map(id =>
        dbServices?.find((item: { id: string | number; service_name: string }) => String(item.id) === String(id))?.service_name || id
      );
      const serviceNames = (appointment.serviceNames && appointment.serviceNames.length > 0)
        ? appointment.serviceNames
        : resolvedServiceNames;

      const customerName = appointment.customerName || customer?.name || 'Walk-in Customer';
      const customerPhone = appointment.phone || customer?.phone || null;
      const employeeName = appointment.employeeName || staffMember?.name || (isUuid(appointment.employeeId) ? null : appointment.employeeId) || null;

      const dbPayload = {
        id: appointment.id,
        shop_id: shopIdNum,
        customer_id: validCustomerId,
        customer_name: customerName,
        customer_phone: customerPhone,
        staff_member_id: isUuid(appointment.employeeId) ? appointment.employeeId : null,
        employee_id: appointment.employeeId || null,
        employee_name: employeeName,
        staff_name: employeeName,
        service_ids: appointment.serviceIds.map(Number).filter(Number.isFinite),
        service_names: serviceNames,
        service_name: serviceNames.join(', '),
        appointment_date: appointment.date,
        appointment_time: toDatabaseTime(appointment.time),
        status: appointment.status,
        total: appointment.total,
        notes: appointment.notes,
      };


      const { data: insertedRow, error: insertError } = await supabase
        .from('appointments')
        .insert(dbPayload)
        .select()
        .single();

      if (insertError) {
        console.error('[AppointmentCreation] Supabase insert failed:', insertError);
        reportPersistenceError('appointments.add', insertError);
        throw new Error(`Failed to save appointment to database: ${insertError.message || 'Database error'}`);
      }

      appointment.bookedDurationMinutes=Number(insertedRow?.booked_duration_minutes || 30);
    }

    // Now that database persistence has succeeded (or Supabase is unconfigured), update state & localStorage
    setAppointments(prev => {
      const updated = [appointment, ...prev.filter(a => a.id !== appointment.id)];
      writeBrowserCache('saloniq_appointments', JSON.stringify(updated));
      return updated;
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('saloniq_appointment_created', { detail: appointment }));
    }

    return appointment;
  };

  const updateAppointment = async (id: string, updates: Partial<Appointment>) => {
    const isStaff = isStaffUser();
    const sanitizedUpdates = { ...updates };
    // Only the transactional payment operation may change payment balances.
    delete sanitizedUpdates.paymentStatus;
    delete sanitizedUpdates.paidAmount;
    delete sanitizedUpdates.paymentMethod;
    delete sanitizedUpdates.paymentReconciliationRequired;
    delete sanitizedUpdates.materialsUsed;
    delete sanitizedUpdates.bookedDurationMinutes;
    delete sanitizedUpdates.materialsRevision;
    delete sanitizedUpdates.materialsReviewRequired;
    if (isStaff) {
      delete sanitizedUpdates.shopId;
      delete sanitizedUpdates.employeeId;
    }

    if (!isSupabaseConfigured) throw new Error('Saving appointments requires a database connection.');

    const dbUpdates: Record<string, unknown> = {};
    if (updates.customerId !== undefined) dbUpdates.customer_id = isUuid(updates.customerId) ? updates.customerId : null;
    if (updates.customerName !== undefined) dbUpdates.customer_name = updates.customerName;
    if (updates.phone !== undefined) dbUpdates.customer_phone = updates.phone;
    if (updates.employeeId !== undefined && !isStaff) dbUpdates.staff_member_id = isUuid(updates.employeeId) ? updates.employeeId : null;
    if (updates.serviceIds !== undefined) dbUpdates.service_ids = updates.serviceIds.map(Number).filter(Number.isFinite);
    if (updates.date !== undefined) dbUpdates.appointment_date = updates.date;
    if (updates.time !== undefined) dbUpdates.appointment_time = toDatabaseTime(updates.time);
    if (updates.status !== undefined) dbUpdates.status = updates.status;
    if (updates.total !== undefined) dbUpdates.total = updates.total;
    if (updates.notes !== undefined) dbUpdates.notes = updates.notes;
    if (updates.shopId !== undefined && !isStaff) dbUpdates.shop_id = updates.shopId;
    dbUpdates.updated_at = new Date().toISOString();

    await (async () => {
      try {
        if (updates.serviceIds !== undefined && updates.serviceIds.length > 0) {
          const numericIds = updates.serviceIds.map(Number).filter(Number.isFinite);
          if (numericIds.length > 0) {
            const { data: dbServices } = await supabase
              .from('services')
              .select('id, service_name')
              .eq('shop_id',activeShopId)
              .in('id', numericIds);
            const serviceNames = updates.serviceIds.map(id =>
              dbServices?.find((s: ServiceNameRow) => String(s.id) === id)?.service_name || id
            );
            dbUpdates.service_names = serviceNames;
          }
        }
        const { error } = await supabase.from('appointments').update(dbUpdates).eq('id', id).eq('shop_id', activeShopId).select('id').single();
        if (error) throw error;
      } catch (err) {
        reportPersistenceError('appointments.update', err);
        throw err;
      }
    })();
    if (getActiveShopIdSync() === activeShopId) {
      setAppointments(prev => {
        const next = prev.map(appointment => appointment.id === id ? { ...appointment, ...sanitizedUpdates } : appointment);
        writeBrowserCache('saloniq_appointments', JSON.stringify(next));
        return next;
      });
      window.dispatchEvent(new CustomEvent('saloniq_appointment_updated'));
    }
  };

  const applyPaymentResult: AppointmentsContextType['applyPaymentResult'] = (id, shopId, paid, paymentStatus, method, status) => {
    setAppointments(prev => prev.map(appointment => appointment.id === id && Number(appointment.shopId) === shopId
      && paid >= Number(appointment.paidAmount || 0)
      ? { ...appointment, paidAmount: paid, paymentStatus, paymentMethod: method, status, paymentReconciliationRequired: false }
      : appointment));
    window.dispatchEvent(new CustomEvent('saloniq_appointment_updated'));
  };

  const adjustFinalPrice: AppointmentsContextType['adjustFinalPrice'] = async (id, finalTotal, expectedTotal, reason) => {
    const appointment = appointments.find(item => item.id === id && Number(item.shopId) === activeShopId);
    if (!appointment || !Number.isFinite(finalTotal) || !Number.isFinite(expectedTotal)) {
      throw new Error('Refresh this appointment before changing its price.');
    }
    const { data, error } = await supabase.rpc('adjust_appointment_final_price', {
      p_appointment_id: id, p_shop_id: activeShopId, p_expected_total: expectedTotal,
      p_final_total: finalTotal, p_reason: reason?.trim() || null,
    });
    if (error) throw new Error(error.message || 'Final price could not be saved.');
    if (!data || data.appointment_id !== id || Number(data.shop_id) !== activeShopId || Number(data.total) !== finalTotal) {
      throw new Error('Final price confirmation was incomplete. Refresh the appointment.');
    }
    if (getActiveShopIdSync() !== activeShopId) return;
    setAppointments(prev => {
      const next = prev.map(item => item.id === id && Number(item.shopId) === activeShopId
        ? { ...item, total: Number(data.total), originalTotal: Number(data.original_total),
          priceAdjustmentReason: reason?.trim() || 'Checkout discount', paymentStatus: data.payment_status }
        : item);
      writeBrowserCache('saloniq_appointments', JSON.stringify(next));
      return next;
    });
    window.dispatchEvent(new CustomEvent('saloniq_appointment_updated'));
  };

  const trustedStaffId = getTrustedStaffId();
  const trustedStaffName = getTrustedStaffName();
  const isStaff = isStaffUser() || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));

  let effectiveStaffId = trustedStaffId;
  let effectiveStaffName = trustedStaffName;
  if (!effectiveStaffId || !effectiveStaffName) {
    try {
      const stored = getPortalCachedUser();
      if (stored) {
        const u = JSON.parse(stored);
        if (u.staffId) effectiveStaffId = String(u.staffId);
        if (u.staffName) effectiveStaffName = u.staffName;
        if (!effectiveStaffId && u.userName) {
          if (u.userName.toLowerCase().includes('deepak')) {
            effectiveStaffId = '4';
            effectiveStaffName = 'Deepak Verma';
          } else if (u.userName.toLowerCase().includes('rahul')) {
            effectiveStaffId = '2';
            effectiveStaffName = 'Rahul Sharma';
          } else if (u.userName.toLowerCase().includes('priyanka')) {
            effectiveStaffId = '1';
            effectiveStaffName = 'Priyanka Patil';
          }
        }
      }
    } catch {
      // Missing or invalid cached user data is handled by the existing fallback.
    }
  }

  const shopIsolatedAppointments = appointments.filter(a => {
    if (Number(a.shopId || 1) !== activeShopId) return false;

    if (isStaff) {
      if (!effectiveStaffId && !effectiveStaffName) return false;
      const isStaffMatch = (effectiveStaffId && String(a.employeeId || '').toLowerCase() === String(effectiveStaffId).toLowerCase()) ||
        (effectiveStaffName && String(a.employeeId || '').toLowerCase() === String(effectiveStaffName).toLowerCase());
      if (!isStaffMatch) return false;
    }

    return true;
  });

  return (
    <AppointmentsContext.Provider 
      value={{ 
        appointments: shopIsolatedAppointments, 
        selectedCustomerId,
        setSelectedCustomerId,
        addAppointment, 
        updateAppointment,
        adjustFinalPrice,
        applyPaymentResult
      }}
    >
      {children}
    </AppointmentsContext.Provider>
  );
}

export function useAppointments() {
  const context = useContext(AppointmentsContext);
  if (context === undefined) {
    throw new Error('useAppointments must be used within an AppointmentsProvider');
  }
  return context;
}
