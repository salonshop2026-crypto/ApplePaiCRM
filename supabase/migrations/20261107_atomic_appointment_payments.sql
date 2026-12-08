-- Apply in staging first. Existing appointments require explicit payment review;
-- historical unlinked bills are preserved and are never matched by name/time.
begin;

alter table public.appointments
  add column if not exists payment_status text not null default 'pending',
  add column if not exists paid_amount numeric(12,2) not null default 0,
  add column if not exists payment_method text;

-- A one-time marker distinguishes old, browser-only payment state from new rows.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
      and table_name = 'appointments' and column_name = 'payment_reconciliation_required') then
    alter table public.appointments add column payment_reconciliation_required boolean not null default true;
    alter table public.appointments alter column payment_reconciliation_required set default false;
  end if;
end $$;

-- Harden defaults even if an older deployment already added nullable columns.
update public.appointments set payment_reconciliation_required = true where payment_reconciliation_required is null;
update public.appointments set paid_amount = 0 where paid_amount is null;
update public.appointments set payment_status = 'pending' where payment_status is null;
alter table public.appointments
  alter column paid_amount set default 0, alter column paid_amount set not null,
  alter column payment_status set default 'pending', alter column payment_status set not null,
  alter column payment_reconciliation_required set default false,
  alter column payment_reconciliation_required set not null;

alter table public.tally_items
  add column if not exists appointment_id uuid references public.appointments(id) on delete restrict;
create index if not exists tally_items_appointment_idx on public.tally_items(shop_id, appointment_id);
create unique index if not exists tally_items_one_pending_appointment_idx
  on public.tally_items(appointment_id) where appointment_id is not null and payment_status = 'pending';
create unique index if not exists tally_items_linked_upi_reference_idx on public.tally_items(shop_id, upi_transaction_id)
  where appointment_id is not null and payment_status = 'completed' and payment_method = 'upi' and upi_transaction_id is not null;

-- Requests retain their original response, including zero-payment/deferred actions.
create table if not exists public.appointment_payment_requests (
  id uuid primary key,
  shop_id bigint not null references public.shops(id),
  appointment_id uuid not null references public.appointments(id),
  amount numeric(12,2) not null,
  method text not null,
  expected_paid numeric(12,2) not null,
  upi_reference text,
  result jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.appointment_payment_requests enable row level security;
revoke all on public.appointment_payment_requests from anon, authenticated;

-- Normal clients cannot forge or alter linked receipts or payment balances.
create or replace function public.guard_appointment_payment_fields()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.paid_amount <> 0 or new.payment_status <> 'pending' or new.payment_reconciliation_required then
        raise exception 'Payments must be recorded through the payment operation';
      end if;
    elsif new.paid_amount is distinct from old.paid_amount
       or new.payment_status is distinct from old.payment_status
       or new.payment_method is distinct from old.payment_method
       or new.payment_reconciliation_required is distinct from old.payment_reconciliation_required then
      raise exception 'Payments must be recorded through the payment operation';
    end if;
  end if;
  if new.total is null or new.paid_amount is null
     or new.total::text in ('NaN', 'Infinity', '-Infinity') or new.paid_amount::text in ('NaN', 'Infinity', '-Infinity')
     or new.total < 0 or new.paid_amount < 0 or new.paid_amount > new.total then
    raise exception 'Invalid appointment total or paid amount; reconcile any refund before reducing the total';
  end if;
  if tg_op = 'UPDATE' then
    if new.status = 'cancelled' and old.status <> 'cancelled'
       and (new.paid_amount > 0 or new.payment_reconciliation_required) then
      raise exception 'Review historical payments and record any refund before cancelling';
    end if;
    if new.shop_id <> old.shop_id and (new.paid_amount > 0 or new.payment_reconciliation_required
       or exists(select 1 from public.tally_items where appointment_id = old.id)) then
      raise exception 'An appointment with payment history cannot be moved to another branch';
    end if;
  end if;
  if not new.payment_reconciliation_required then
    new.payment_status := case when new.paid_amount >= new.total and new.total > 0 then 'completed'
      when new.paid_amount > 0 then 'partial' else 'pending' end;
  end if;
  return new;
end $$;
drop trigger if exists appointments_guard_payment_fields on public.appointments;
create trigger appointments_guard_payment_fields before insert or update on public.appointments
  for each row execute function public.guard_appointment_payment_fields();

create or replace function public.guard_linked_tally_receipt()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' and new.payment_status = 'completed' then
      raise exception 'New paid receipts must be recorded through the payment operation';
    end if;
    if tg_op <> 'INSERT' and old.payment_status = 'completed' then
      raise exception 'Posted receipts are immutable; use an audited reconciliation or refund operation';
    end if;
    if tg_op = 'UPDATE' and new.payment_status = 'completed' then
      raise exception 'New paid receipts must be recorded through the payment operation';
    end if;
    if tg_op <> 'INSERT' and old.appointment_id is not null then
      raise exception 'Linked payment records can only be changed through the payment operation';
    end if;
    if tg_op <> 'DELETE' and new.appointment_id is not null then
      raise exception 'Linked payment records can only be changed through the payment operation';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists tally_guard_linked_receipt on public.tally_items;
create trigger tally_guard_linked_receipt before insert or update or delete on public.tally_items
  for each row execute function public.guard_linked_tally_receipt();

-- Recalculate a customer's balance only after every historical appointment for
-- that branch/customer has been reviewed. Never erase an unresolved old balance.
create or replace function public.refresh_customer_appointment_balance()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.customer_id is not null and not exists (
    select 1 from public.appointments a where a.customer_id = new.customer_id
      and a.shop_id = new.shop_id and a.payment_reconciliation_required
  ) then
    update public.customers set pending_amount = coalesce((
      select sum(greatest(0, a.total - a.paid_amount)) from public.appointments a
      where a.customer_id = new.customer_id and a.shop_id = new.shop_id and a.status <> 'cancelled'
    ), 0) where id = new.customer_id and shop_id = new.shop_id;
  end if;
  return new;
end $$;
revoke all on function public.refresh_customer_appointment_balance() from public, anon, authenticated;
drop trigger if exists appointments_refresh_customer_balance on public.appointments;
create trigger appointments_refresh_customer_balance after insert or update of paid_amount, total, status, payment_reconciliation_required
  on public.appointments for each row execute function public.refresh_customer_appointment_balance();

create or replace function public.refresh_pending_appointment_bill()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not new.payment_reconciliation_required then
    if new.status = 'cancelled' or new.total <= new.paid_amount then
      delete from public.tally_items where appointment_id = new.id and payment_status = 'pending';
    else
      update public.tally_items set total_cost = new.total - new.paid_amount
        where appointment_id = new.id and payment_status = 'pending';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.refresh_pending_appointment_bill() from public, anon, authenticated;
drop trigger if exists appointments_refresh_pending_bill on public.appointments;
create trigger appointments_refresh_pending_bill after update of total, paid_amount, status on public.appointments
  for each row execute function public.refresh_pending_appointment_bill();

create or replace function public.record_appointment_payment(
  p_appointment_id uuid, p_amount numeric, p_method text, p_request_id uuid,
  p_expected_paid numeric, p_upi_reference text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  appointment public.appointments%rowtype;
  previous_request public.appointment_payment_requests%rowtype;
  balance numeric(12,2);
  receipt public.tally_items%rowtype;
  response jsonb;
  local_now timestamp := timezone('Asia/Kolkata', now());
begin
  if auth.uid() is null or p_request_id is null then raise exception 'Authentication and request ID are required'; end if;
  if p_amount is null or p_amount::text in ('NaN', 'Infinity', '-Infinity') or p_amount < 0
     or round(p_amount, 2) <> p_amount or p_expected_paid is null
     or p_expected_paid::text in ('NaN', 'Infinity', '-Infinity') or p_expected_paid < 0
     or p_method is null or p_method not in ('cash', 'card', 'upi', 'pending')
     or (p_method = 'pending' and p_amount <> 0) or (p_method <> 'pending' and p_amount <= 0) then
    raise exception 'Invalid payment amount or method';
  end if;

  -- Lock one appointment before evaluating the remaining balance.
  select * into appointment from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'Appointment not found'; end if;
  if not coalesce(public.is_admin() or (appointment.shop_id = public.current_authorized_shop_id() and (
      public.get_auth_user_role() = 'MANAGER' or
      (public.get_auth_user_role() = 'STAFF' and appointment.staff_member_id = public.current_staff_member_id())
    )), false) then raise exception 'Not authorized for this appointment'; end if;

  -- Replaying a request returns its response without charging again. Reusing
  -- an ID for another payload is rejected, including across appointments.
  select * into previous_request from public.appointment_payment_requests where id = p_request_id;
  if found then
    if previous_request.appointment_id <> p_appointment_id or previous_request.amount <> p_amount
       or previous_request.method <> p_method
       or previous_request.upi_reference is distinct from nullif(trim(p_upi_reference), '') then
      raise exception 'Payment request ID was already used for a different payment';
    end if;
    return previous_request.result;
  end if;
  if appointment.payment_reconciliation_required then
    raise exception 'Historical payment needs administrator reconciliation before collecting another payment';
  end if;
  if appointment.status = 'cancelled' then raise exception 'Cannot collect payment for a cancelled appointment'; end if;
  if appointment.paid_amount <> p_expected_paid then
    raise exception 'Payment balance changed. Refresh the appointment before collecting payment';
  end if;
  balance := appointment.total - appointment.paid_amount;
  if balance <= 0 or p_amount > balance then raise exception 'Payment exceeds the outstanding balance'; end if;

  if p_amount > 0 then
    insert into public.tally_items(id, shop_id, appointment_id, entry_date, entry_time,
      customer_name, customer_phone, staff_name, services, total_cost,
      payment_method, payment_status, payment_date, upi_transaction_id)
    values (p_request_id, appointment.shop_id, appointment.id, local_now::date, local_now::time,
      coalesce(appointment.customer_name, 'Customer'), appointment.customer_phone,
      coalesce((select name from public.staff_members where id = appointment.staff_member_id and shop_id = appointment.shop_id), appointment.employee_name),
      jsonb_build_array(jsonb_build_object('name', coalesce(nullif(array_to_string(appointment.service_names, ', '), ''), 'Appointment payment'),
        'price', p_amount)), p_amount, p_method, 'completed', local_now::date, nullif(trim(p_upi_reference), ''))
    returning * into receipt;
    update public.appointments set paid_amount = paid_amount + p_amount, payment_method = p_method,
      status = 'completed', updated_at = now() where id = appointment.id returning * into appointment;
  end if;

  balance := appointment.total - appointment.paid_amount;
  -- Outstanding bills are summaries, never additional receipts.
  delete from public.tally_items where appointment_id = appointment.id and payment_status = 'pending';
  if balance > 0 then
    insert into public.tally_items(shop_id, appointment_id, entry_date, entry_time,
      customer_name, customer_phone, staff_name, services, total_cost, payment_method, payment_status)
    values (appointment.shop_id, appointment.id, appointment.appointment_date, appointment.appointment_time,
      coalesce(appointment.customer_name, 'Customer'), appointment.customer_phone,
      coalesce((select name from public.staff_members where id = appointment.staff_member_id and shop_id = appointment.shop_id), appointment.employee_name),
      '[]'::jsonb, balance, 'cash', 'pending');
  end if;
  response := jsonb_build_object('appointment_id', appointment.id, 'shop_id', appointment.shop_id,
    'paid_amount', appointment.paid_amount, 'payment_status', appointment.payment_status,
    'payment_method', appointment.payment_method, 'status', appointment.status,
    'payment_reconciliation_required', false, 'receipt', case when p_amount > 0 then to_jsonb(receipt) else null end);
  insert into public.appointment_payment_requests(id, shop_id, appointment_id, amount, method,
    expected_paid, upi_reference, result, created_by)
  values (p_request_id, appointment.shop_id, appointment.id, p_amount, p_method, p_expected_paid,
    nullif(trim(p_upi_reference), ''), response, auth.uid());
  return response;
end $$;
revoke all on function public.record_appointment_payment(uuid,numeric,text,uuid,numeric,text) from public, anon;
grant execute on function public.record_appointment_payment(uuid,numeric,text,uuid,numeric,text) to authenticated;

create table if not exists public.appointment_payment_reconciliations (
  id uuid primary key, appointment_id uuid not null unique references public.appointments(id),
  receipt_ids uuid[] not null, note text not null, reviewed_by uuid not null references auth.users(id),
  reviewed_at timestamptz not null default now()
);
alter table public.appointment_payment_reconciliations enable row level security;
revoke all on public.appointment_payment_reconciliations from anon, authenticated;

-- An administrator explicitly selects historical receipts; no heuristic linking
-- or new revenue is created. An empty list explicitly confirms an unpaid invoice.
create or replace function public.reconcile_appointment_payment(
  p_appointment_id uuid, p_receipt_ids uuid[], p_note text, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  appointment public.appointments%rowtype;
  previous_review public.appointment_payment_reconciliations%rowtype;
  receipt public.tally_items%rowtype;
  total_paid numeric(12,2) := 0;
  receipt_count integer := 0;
  selected_ids uuid[] := coalesce(p_receipt_ids, '{}'::uuid[]);
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Only administrators can reconcile historical payments'; end if;
  if p_request_id is null or length(trim(coalesce(p_note, ''))) < 10 then raise exception 'A review note and request ID are required'; end if;
  if cardinality(selected_ids) <> (select count(distinct id) from unnest(selected_ids) id) then raise exception 'Duplicate receipt selection'; end if;
  select * into appointment from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'Appointment not found'; end if;
  select * into previous_review from public.appointment_payment_reconciliations where appointment_id = appointment.id;
  if found then
    if previous_review.id <> p_request_id or not (previous_review.receipt_ids @> selected_ids and previous_review.receipt_ids <@ selected_ids)
       or previous_review.note <> trim(p_note) then raise exception 'This appointment was already reviewed'; end if;
  else
    if not appointment.payment_reconciliation_required then raise exception 'This appointment does not require historical review'; end if;
    for receipt in select * from public.tally_items where id = any(selected_ids) order by id for update loop
      if receipt.shop_id <> appointment.shop_id or receipt.payment_status <> 'completed'
         or receipt.appointment_id is not null or receipt.total_cost <= 0 then
        raise exception 'Choose only unlinked paid receipts from the same branch';
      end if;
      receipt_count := receipt_count + 1;
      total_paid := total_paid + receipt.total_cost;
    end loop;
    if receipt_count <> cardinality(selected_ids) or total_paid > appointment.total then raise exception 'Receipt selection is missing records or exceeds the invoice total'; end if;
    update public.tally_items set appointment_id = appointment.id where id = any(selected_ids);
    update public.appointments set paid_amount = total_paid, payment_reconciliation_required = false,
      updated_at = now() where id = appointment.id returning * into appointment;
    insert into public.appointment_payment_reconciliations(id, appointment_id, receipt_ids, note, reviewed_by)
      values(p_request_id, appointment.id, selected_ids, trim(p_note), auth.uid());
  end if;
  return jsonb_build_object('appointment_id', appointment.id, 'shop_id', appointment.shop_id,
    'paid_amount', appointment.paid_amount, 'payment_status', appointment.payment_status,
    'payment_method', appointment.payment_method, 'status', appointment.status,
    'payment_reconciliation_required', false);
end $$;
revoke all on function public.reconcile_appointment_payment(uuid,uuid[],text,uuid) from public, anon;
grant execute on function public.reconcile_appointment_payment(uuid,uuid[],text,uuid) to authenticated;

-- One read policy for staff to see receipts for their assigned appointments.
drop policy if exists staff_own_appointment_tally_read on public.tally_items;
create policy staff_own_appointment_tally_read on public.tally_items for select to authenticated
  using (public.get_auth_user_role() = 'STAFF' and shop_id = public.current_authorized_shop_id()
    and exists(select 1 from public.appointments a where a.id = tally_items.appointment_id
      and a.staff_member_id = public.current_staff_member_id()));

do $$ declare target text; begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    foreach target in array array['appointments', 'tally_items'] loop
      if not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime'
          and schemaname = 'public' and tablename = target) then
        execute format('alter publication supabase_realtime add table public.%I', target);
      end if;
    end loop;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
