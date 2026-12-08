-- Preserve cancelled appointment invoices in Billing & POS instead of deleting
-- their pending billing row. Cancelled amounts remain audit-only and are never
-- included in net revenue.
begin;

create or replace function public.refresh_pending_appointment_bill()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  local_now timestamp := timezone('Asia/Kolkata', now());
  changed_rows integer := 0;
  remaining_balance numeric(12,2);
begin
  if new.payment_reconciliation_required then
    return new;
  end if;

  remaining_balance := greatest(0, new.total - new.paid_amount);

  if new.status = 'cancelled' then
    if old.status is distinct from 'cancelled' then
      update public.tally_items
      set entry_date = local_now::date,
          entry_time = local_now::time,
          total_cost = remaining_balance,
          payment_status = 'cancelled',
          payment_date = local_now::date,
          updated_at = now()
      where appointment_id = new.id
        and payment_status = 'pending';

      get diagnostics changed_rows = row_count;

      if changed_rows = 0 and not exists (
        select 1
        from public.tally_items
        where appointment_id = new.id
          and payment_status = 'cancelled'
      ) then
        insert into public.tally_items (
          shop_id,
          appointment_id,
          entry_date,
          entry_time,
          customer_name,
          customer_phone,
          staff_name,
          services,
          total_cost,
          payment_method,
          payment_status,
          payment_date
        ) values (
          new.shop_id,
          new.id,
          local_now::date,
          local_now::time,
          coalesce(nullif(new.customer_name, ''), 'Customer'),
          new.customer_phone,
          coalesce(
            (select sm.name from public.staff_members sm
             where sm.id = new.staff_member_id and sm.shop_id = new.shop_id),
            nullif(new.employee_name, ''),
            'Unassigned'
          ),
          jsonb_build_array(jsonb_build_object(
            'name', coalesce(nullif(array_to_string(new.service_names, ', '), ''), 'Cancelled appointment'),
            'price', remaining_balance
          )),
          remaining_balance,
          case when new.payment_method in ('cash', 'card', 'upi') then new.payment_method else 'cash' end,
          'cancelled',
          local_now::date
        );
      end if;
    end if;
  elsif new.total <= new.paid_amount then
    delete from public.tally_items
    where appointment_id = new.id
      and payment_status = 'pending';
  else
    update public.tally_items
    set total_cost = remaining_balance,
        updated_at = now()
    where appointment_id = new.id
      and payment_status = 'pending';
  end if;

  return new;
end;
$$;

revoke all on function public.refresh_pending_appointment_bill() from public, anon, authenticated;

drop trigger if exists appointments_refresh_pending_bill on public.appointments;
create trigger appointments_refresh_pending_bill
after update of total, paid_amount, status on public.appointments
for each row execute function public.refresh_pending_appointment_bill();

-- Backfill existing valid unpaid cancellations so historical reports are complete.
insert into public.tally_items (
  shop_id,
  appointment_id,
  entry_date,
  entry_time,
  customer_name,
  customer_phone,
  staff_name,
  services,
  total_cost,
  payment_method,
  payment_status,
  payment_date
)
select
  a.shop_id,
  a.id,
  timezone('Asia/Kolkata', coalesce(a.updated_at, a.created_at, now()))::date,
  timezone('Asia/Kolkata', coalesce(a.updated_at, a.created_at, now()))::time,
  coalesce(nullif(a.customer_name, ''), 'Customer'),
  a.customer_phone,
  coalesce(
    (select sm.name from public.staff_members sm
     where sm.id = a.staff_member_id and sm.shop_id = a.shop_id),
    nullif(a.employee_name, ''),
    'Unassigned'
  ),
  jsonb_build_array(jsonb_build_object(
    'name', coalesce(nullif(array_to_string(a.service_names, ', '), ''), 'Cancelled appointment'),
    'price', greatest(0, a.total - a.paid_amount)
  )),
  greatest(0, a.total - a.paid_amount),
  case when a.payment_method in ('cash', 'card', 'upi') then a.payment_method else 'cash' end,
  'cancelled',
  timezone('Asia/Kolkata', coalesce(a.updated_at, a.created_at, now()))::date
from public.appointments a
where a.status = 'cancelled'
  and not a.payment_reconciliation_required
  and a.paid_amount = 0
  and not exists (
    select 1 from public.tally_items t
    where t.appointment_id = a.id
      and t.payment_status = 'cancelled'
  );

notify pgrst, 'reload schema';
commit;
