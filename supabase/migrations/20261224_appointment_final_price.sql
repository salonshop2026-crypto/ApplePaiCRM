-- A checkout discount changes the amount due, never the catalog service price
-- or a posted receipt. Keep the original appointment price for history.
alter table public.appointments
  add column if not exists original_total numeric(12,2),
  add column if not exists price_adjustment_reason text,
  add column if not exists price_adjusted_at timestamptz,
  add column if not exists price_adjusted_by uuid;

-- Editing the booked services starts a new service-price baseline.
create or replace function public.reset_appointment_price_on_service_change()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.service_ids is distinct from old.service_ids then
    new.original_total := null;
    new.price_adjustment_reason := null;
    new.price_adjusted_at := null;
    new.price_adjusted_by := null;
  end if;
  return new;
end $$;
drop trigger if exists appointments_reset_price_on_service_change on public.appointments;
create trigger appointments_reset_price_on_service_change before update on public.appointments
  for each row execute function public.reset_appointment_price_on_service_change();

create table if not exists public.appointment_price_adjustments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  shop_id integer not null,
  previous_total numeric(12,2) not null,
  original_total numeric(12,2) not null,
  final_total numeric(12,2) not null,
  reason text not null,
  changed_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists appointment_price_adjustments_appointment_idx
  on public.appointment_price_adjustments (appointment_id, created_at desc);
alter table public.appointment_price_adjustments enable row level security;
revoke all on public.appointment_price_adjustments from anon, authenticated;

create or replace function public.adjust_appointment_final_price(
  p_appointment_id uuid, p_shop_id integer, p_expected_total numeric,
  p_final_total numeric, p_reason text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  appointment public.appointments%rowtype;
  base_total numeric(12,2);
  reason_text text;
begin
  if auth.uid() is null then raise exception 'Sign in before adjusting an appointment price'; end if;
  if p_shop_id is null or p_expected_total is null or p_final_total is null
     or p_final_total::text in ('NaN', 'Infinity', '-Infinity')
     or p_expected_total::text in ('NaN', 'Infinity', '-Infinity')
     or round(p_final_total, 2) <> p_final_total or p_final_total <= 0 then
    raise exception 'Enter a valid final price';
  end if;

  select * into appointment from public.appointments where id = p_appointment_id for update;
  if not found or appointment.shop_id <> p_shop_id then raise exception 'Appointment not found in this branch'; end if;
  if not coalesce(public.is_admin() or (appointment.shop_id = public.current_authorized_shop_id() and (
      public.get_auth_user_role() = 'MANAGER' or
      (public.get_auth_user_role() = 'STAFF' and appointment.staff_member_id = public.current_staff_member_id())
    )), false) then raise exception 'Not authorized for this appointment'; end if;
  if appointment.status = 'cancelled' or appointment.payment_reconciliation_required then
    raise exception 'This appointment cannot be repriced until its payments are reviewed';
  end if;
  if appointment.total <> p_expected_total then raise exception 'Appointment price changed. Refresh before saving'; end if;
  base_total := coalesce(appointment.original_total, appointment.total);
  if p_final_total > base_total then raise exception 'Final price cannot exceed the original service price'; end if;
  if p_final_total < appointment.paid_amount then raise exception 'Final price cannot be lower than money already received'; end if;
  if p_final_total = appointment.total then
    return jsonb_build_object('appointment_id', appointment.id, 'shop_id', appointment.shop_id,
      'original_total', base_total, 'total', appointment.total, 'payment_status', appointment.payment_status);
  end if;

  reason_text := left(coalesce(nullif(trim(p_reason), ''), 'Checkout discount'), 500);
  update public.appointments set original_total = base_total, total = p_final_total,
    price_adjustment_reason = reason_text, price_adjusted_at = now(),
    price_adjusted_by = auth.uid(), updated_at = now()
  where id = appointment.id returning * into appointment;
  insert into public.appointment_price_adjustments
    (appointment_id, shop_id, previous_total, original_total, final_total, reason, changed_by)
  values (appointment.id, appointment.shop_id, p_expected_total, base_total,
    p_final_total, reason_text, auth.uid());

  return jsonb_build_object('appointment_id', appointment.id, 'shop_id', appointment.shop_id,
    'original_total', base_total, 'total', appointment.total, 'payment_status', appointment.payment_status);
end $$;
revoke all on function public.adjust_appointment_final_price(uuid,integer,numeric,numeric,text) from public, anon;
grant execute on function public.adjust_appointment_final_price(uuid,integer,numeric,numeric,text) to authenticated;
