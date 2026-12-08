import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, Clock3, Loader2, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import type { SalonService } from "@/contexts/ServicesContext";
import { useCustomerAuth } from "@/contexts/CustomerAuthContext";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { validateIndianPhone } from "@/utils/validation";

interface AvailabilitySlot {
  time: string;
  label: string;
  status: "available" | "booked" | "past" | "absent";
  available: boolean;
}

interface AvailableStaffMember {
  id: string;
  name: string;
  role: string;
  photo: string;
  isAbsent: boolean;
  workingStart: string;
  workingEnd: string;
  slots: AvailabilitySlot[];
}

interface AvailabilityResponse {
  durationMinutes: number;
  staff: AvailableStaffMember[];
}

export interface PublicBookingConfirmation {
  id: string;
  name: string;
  phone: string;
  date: string;
  time: string;
  staffId: string;
  staffName: string;
  services: SalonService[];
  total: number;
}

interface PublicAppointmentBookingFormProps {
  selectedServices: SalonService[];
  catalogError: string | null;
  defaultName?: string;
  defaultPhone?: string;
  onBooked: (confirmation: PublicBookingConfirmation) => void;
}

type BookingStep = "date" | "staff" | "slot" | "confirm";

const bookingStepMeta: Record<BookingStep, { number: number; instruction: string }> = {
  date: { number: 1, instruction: "Select your appointment date" },
  staff: { number: 2, instruction: "Choose your salon professional" },
  slot: { number: 3, instruction: "Select an available time slot" },
  confirm: { number: 4, instruction: "Review and confirm your appointment" },
};

const indiaToday = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

const displayTime = (value: string) => {
  const [hourText, minute = "00"] = value.split(":");
  const hour = Number(hourText);
  if (!Number.isFinite(hour)) return value;
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour.toString().padStart(2, "0")}:${minute} ${suffix}`;
};

const isCanonicalHourlySlot = (value: string) => {
  const [hourText, minuteText = ""] = value.split(":");
  const hour = Number(hourText);
  return Number.isInteger(hour) && hour >= 9 && hour <= 23 && minuteText === "00";
};

const mapAvailability = (payload: unknown): AvailabilityResponse => {
  if (!payload || typeof payload !== "object") return { durationMinutes: 0, staff: [] };
  const record = payload as Record<string, unknown>;
  const rawStaff = Array.isArray(record.staff) ? record.staff : [];
  return {
    durationMinutes: Number(record.duration_minutes || 0),
    staff: rawStaff.flatMap((item): AvailableStaffMember[] => {
      if (!item || typeof item !== "object") return [];
      const staff = item as Record<string, unknown>;
      const id = typeof staff.id === "string" ? staff.id : "";
      if (!id) return [];
      const rawSlots = Array.isArray(staff.slots) ? staff.slots : [];
      return [{
        id,
        name: typeof staff.name === "string" ? staff.name : "Salon Professional",
        role: typeof staff.role === "string" ? staff.role : "Stylist",
        photo: typeof staff.photo === "string" ? staff.photo : "",
        isAbsent: staff.is_absent === true,
        workingStart: typeof staff.working_start === "string" ? staff.working_start.slice(0, 5) : "09:00",
        workingEnd: typeof staff.working_end === "string" ? staff.working_end.slice(0, 5) : "20:00",
        slots: rawSlots.flatMap((slot): AvailabilitySlot[] => {
          if (!slot || typeof slot !== "object") return [];
          const value = slot as Record<string, unknown>;
          const time = typeof value.time === "string" ? value.time.slice(0, 5) : "";
          const label = typeof value.label === "string" ? value.label : displayTime(time);
          const status = value.status === "booked" || value.status === "past" || value.status === "absent" ? value.status : "available";
          return time && isCanonicalHourlySlot(time)
            ? [{ time, label, status, available: value.available === true }]
            : [];
        }),
      }];
    }),
  };
};

export function PublicAppointmentBookingForm({
  selectedServices,
  catalogError,
  defaultName = "",
  defaultPhone = "",
  onBooked,
}: PublicAppointmentBookingFormProps) {
  const customerAuth = useCustomerAuth();
  const [appointmentDate, setAppointmentDate] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [notes, setNotes] = useState("");
  const [availability, setAvailability] = useState<AvailabilityResponse>({ durationMinutes: 0, staff: [] });
  const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const numericServiceIds = useMemo(
    () => selectedServices.map(service => Number(service.id)).filter(id => Number.isInteger(id) && id > 0),
    [selectedServices],
  );

  const loadAvailability = useCallback(async () => {
    setSelectedStaffId("");
    setSelectedTime("");
    setAvailabilityError("");

    if (!appointmentDate || numericServiceIds.length !== selectedServices.length) {
      setAvailability({ durationMinutes: 0, staff: [] });
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setAvailabilityError("Booking availability is temporarily unavailable. Please try again later.");
      return;
    }

    setIsLoadingAvailability(true);
    try {
      const { data, error } = await supabase.rpc("get_public_booking_availability", {
        p_service_ids: numericServiceIds,
        p_appointment_date: appointmentDate,
      });
      if (error) throw error;
      setAvailability(mapAvailability(data));
    } catch (error: unknown) {
      setAvailability({ durationMinutes: 0, staff: [] });
      setAvailabilityError(error instanceof Error ? error.message : "Unable to load staff availability.");
    } finally {
      setIsLoadingAvailability(false);
    }
  }, [appointmentDate, numericServiceIds, selectedServices.length]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  const selectedStaff = availability.staff.find(staff => staff.id === selectedStaffId);
  const availableSlotCount = selectedStaff?.slots.filter(slot => slot.available).length || 0;
  const bookingStep: BookingStep = !appointmentDate
    ? "date"
    : !selectedStaff
      ? "staff"
      : !selectedTime
        ? "slot"
        : "confirm";
  const activeStep = bookingStepMeta[bookingStep];
  const activeStepClass = "border-amber-400 bg-amber-100/80 ring-4 ring-amber-300/35 shadow-[0_10px_28px_rgba(180,125,25,0.14)]";

  const submitBooking = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!customerAuth.isCustomer || !customerAuth.profile) {
      toast.error('Sign in or create an account before booking an appointment.');
      return;
    }
    const customerName = customerAuth.profile.name.trim();
    const customerPhone = customerAuth.profile.phone.replace(/\D/g, '').slice(-10);
    const phoneValidation = validateIndianPhone(customerPhone);
    if (catalogError) {
      toast.error(catalogError);
      return;
    }
    if (numericServiceIds.length !== selectedServices.length) {
      toast.error("One or more selected services are no longer available.");
      return;
    }
    if (!customerName.trim() || !phoneValidation.isValid || !appointmentDate || !selectedStaff || !selectedTime) {
      toast.error(phoneValidation.isValid ? "Select a date, staff member, and available time slot." : phoneValidation.error);
      return;
    }
    if (!selectedStaff.slots.some(slot => slot.time === selectedTime && slot.available)) {
      toast.error("That time slot is no longer available. Please choose another slot.");
      void loadAvailability();
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.rpc("create_public_staff_appointment", {
        p_service_ids: numericServiceIds,
        p_staff_member_id: selectedStaff.id,
        p_customer_name: customerName.trim(),
        p_customer_phone: customerPhone,
        p_appointment_date: appointmentDate,
        p_appointment_time: selectedTime,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;

      onBooked({
        id: String(data || ""),
        name: customerName.trim(),
        phone: customerPhone,
        date: appointmentDate,
        time: displayTime(selectedTime),
        staffId: selectedStaff.id,
        staffName: selectedStaff.name,
        services: [...selectedServices],
        total: selectedServices.reduce((sum, service) => sum + service.price, 0),
      });
      setNotes("");
      toast.success("Appointment booked successfully.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unable to create the appointment.";
      toast.error(message);
      setSelectedTime("");
      void loadAvailability();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={submitBooking} className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-black text-foreground">Complete your appointment</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {selectedServices.map(service => service.name).join(", ") || "Validating selected services…"}
          </p>
        </div>
        {availability.durationMinutes > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-900 border border-amber-200">
            <Clock3 className="h-3.5 w-3.5" /> {availability.durationMinutes} min
          </span>
        )}
      </div>

      <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl border border-amber-300 bg-white/90 p-3 text-amber-950 shadow-sm">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-black text-amber-950">
          {activeStep.number}
        </span>
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-700">Step {activeStep.number} of 4</p>
          <p className="text-sm font-extrabold">{activeStep.instruction}</p>
        </div>
      </div>

      {catalogError && <p role="alert" className="text-sm font-semibold text-red-700">{catalogError}</p>}

      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-extrabold">{customerAuth.profile?.name || defaultName || 'Verified customer'}</p>
          <p className="mt-0.5 text-[11px] text-emerald-800 dark:text-emerald-200">
            +91 {(customerAuth.profile?.phone || defaultPhone).replace(/\D/g, '').slice(-10)}
          </p>
        </div>
        <span className="rounded-full bg-emerald-600 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-white">Verified</span>
      </div>

      <section
        aria-current={bookingStep === "date" ? "step" : undefined}
        className={`max-w-md rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-200 ${bookingStep === "date" ? activeStepClass : "border-transparent"}`}
      >
        <label className="block space-y-1.5 text-xs font-bold text-foreground">
          <span className="flex items-center gap-2">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-[10px] font-black text-amber-950">1</span>
            Appointment date
          </span>
          <span className="relative block">
            <CalendarDays className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-700" />
            <input required type="date" min={indiaToday()} value={appointmentDate} onChange={event => setAppointmentDate(event.target.value)} className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-3 text-base sm:text-sm font-normal" />
          </span>
        </label>
      </section>

      <section
        aria-labelledby="booking-staff-heading"
        aria-current={bookingStep === "staff" ? "step" : undefined}
        className={`space-y-2.5 rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-200 ${bookingStep === "staff" ? activeStepClass : "border-transparent"}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="booking-staff-heading" className="flex items-center gap-2 text-sm font-black text-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-[10px] font-black text-amber-950">2</span>
              Choose your salon professional
            </h3>
            <p className="text-xs text-muted-foreground">Staff shown below are active at this branch.</p>
          </div>
          {appointmentDate && !isLoadingAvailability && (
            <button type="button" onClick={() => void loadAvailability()} className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-950">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          )}
        </div>

        {!appointmentDate ? (
          <p className="rounded-xl border border-dashed border-amber-300 bg-white/70 p-4 text-sm text-amber-900">Select an appointment date to view staff and live slots.</p>
        ) : isLoadingAvailability ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border bg-white p-4 text-sm font-semibold text-stone-700">
            <Loader2 className="h-4 w-4 animate-spin text-amber-600" /> Checking live availability…
          </div>
        ) : availabilityError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p className="font-semibold">{availabilityError}</p>
            <button type="button" onClick={() => void loadAvailability()} className="mt-2 font-bold underline underline-offset-2">Try again</button>
          </div>
        ) : availability.staff.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-700">No staff members are available on this date. Please select another date.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {availability.staff.map(staff => {
              const availableCount = staff.slots.filter(slot => slot.available).length;
              const selected = selectedStaffId === staff.id;
              return (
                <button
                  key={staff.id}
                  type="button"
                  disabled={staff.isAbsent}
                  onClick={() => {
                    setSelectedStaffId(staff.id);
                    setSelectedTime("");
                  }}
                  className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-colors ${staff.isAbsent ? "cursor-not-allowed border-red-200 bg-red-50/60 opacity-70" : selected ? "border-amber-500 bg-amber-100" : "border-stone-200 bg-white hover:border-amber-300"}`}
                  aria-pressed={selected}
                >
                  {staff.photo ? (
                    <img src={staff.photo} alt="" className="h-10 w-10 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-700"><UserRound className="h-5 w-5" /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black text-foreground">{staff.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{staff.role} · {staff.isAbsent ? "Absent on this date" : `${availableCount} slots`}</span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-amber-800" />}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {selectedStaff && (
        <section
          aria-labelledby="booking-slots-heading"
          aria-current={bookingStep === "slot" ? "step" : undefined}
          className={`space-y-2.5 rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-200 ${bookingStep === "slot" ? activeStepClass : "border-transparent"}`}
        >
          <div>
            <h3 id="booking-slots-heading" className="flex items-center gap-2 text-sm font-black text-foreground">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-[10px] font-black text-amber-950">3</span>
              Choose an available time
            </h3>
            <p className="text-xs text-muted-foreground">Booked, elapsed, and absent slots cannot be selected.</p>
          </div>
          {availableSlotCount === 0 && selectedStaff.slots.length > 0 && (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-700">{selectedStaff.isAbsent ? `${selectedStaff.name} is absent on this date.` : `All slots for ${selectedStaff.name} are currently booked or elapsed.`} Choose another professional or date.</p>
          )}
          {selectedStaff.slots.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-700">No slots are available for {selectedStaff.name} on this date. Choose another professional or date.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {selectedStaff.slots.map(slot => {
                const selected = selectedTime === slot.time;
                return (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setSelectedTime(slot.time)}
                    className={`min-h-12 rounded-xl border px-2 py-1.5 text-xs font-bold transition-colors ${selected ? "border-amber-500 bg-amber-500 text-amber-950" : slot.available ? "border-stone-200 bg-white text-amber-950 hover:border-amber-400" : "cursor-not-allowed border-stone-200 bg-stone-100 text-muted-foreground line-through"}`}
                    aria-label={`${slot.label} ${slot.available ? "available" : slot.status}`}
                  >
                    <span className="block">{slot.label}</span>
                    {!slot.available && <span className="block text-[10px] no-underline">{slot.status === "absent" ? "Absent" : slot.status === "booked" ? "Booked" : "Elapsed"}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      <label className="block space-y-1.5 text-xs font-bold text-foreground">
        Notes <span className="font-normal text-muted-foreground">(optional)</span>
        <input value={notes} onChange={event => setNotes(event.target.value)} maxLength={500} placeholder="Any preference or message for the salon" className="w-full rounded-xl border bg-background px-3 py-2.5 text-base sm:text-sm font-normal" />
      </label>

      <div
        aria-current={bookingStep === "confirm" ? "step" : undefined}
        className={`w-full rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-200 sm:w-fit ${bookingStep === "confirm" ? activeStepClass : "border-transparent"}`}
      >
        <p className="mb-2 flex items-center gap-2 text-xs font-black text-foreground">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-[10px] font-black text-amber-950">4</span>
          Confirm your booking
        </p>
        <button
          type="submit"
          disabled={isSubmitting || isLoadingAvailability || !!catalogError || !selectedStaff || !selectedTime}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-black text-amber-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Confirming availability…</> : <><CalendarDays className="h-4 w-4" /> Confirm Appointment</>}
        </button>
      </div>
    </form>
  );
}
