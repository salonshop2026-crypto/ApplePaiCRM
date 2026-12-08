-- Persist every signed-in public customer's account data in Supabase.
-- This migration is idempotent and safe to reuse for each single-owner client.
begin;

-- Older client databases were created before authenticated public records had
-- a durable customer foreign key.  Add the complete persistence contract
-- before creating indexes/RPCs so this migration also repairs those projects.
alter table public.appointments
  add column if not exists customer_id uuid references public.customers(id) on delete set null;

alter table public.store_orders
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists subtotal_amount numeric(12,2),
  add column if not exists tax_amount numeric(12,2) not null default 0,
  add column if not exists fee_amount numeric(12,2) not null default 0,
  add column if not exists tax_details jsonb not null default '[]'::jsonb,
  add column if not exists fee_details jsonb not null default '[]'::jsonb;

-- Link legacy rows to the verified customer from the same shop.  Only the
-- final ten phone digits are compared so both +91XXXXXXXXXX and XXXXXXXXXX
-- formats are handled. Existing non-null links are never overwritten.
update public.appointments appointment
set customer_id = (
  select customer.id
  from public.customers customer
  where customer.shop_id = appointment.shop_id
    and right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
      = right(regexp_replace(coalesce(appointment.customer_phone, ''), '\D', '', 'g'), 10)
    and length(right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)) = 10
  order by (customer.auth_user_id is not null) desc, customer.created_at
  limit 1
)
where appointment.customer_id is null
  and length(right(regexp_replace(coalesce(appointment.customer_phone, ''), '\D', '', 'g'), 10)) = 10;

update public.store_orders store_order
set customer_id = (
  select customer.id
  from public.customers customer
  where customer.shop_id = store_order.shop_id
    and right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
      = right(regexp_replace(coalesce(store_order.customer_phone, ''), '\D', '', 'g'), 10)
    and length(right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)) = 10
  order by (customer.auth_user_id is not null) desc, customer.created_at
  limit 1
)
where store_order.customer_id is null
  and length(right(regexp_replace(coalesce(store_order.customer_phone, ''), '\D', '', 'g'), 10)) = 10;

create table if not exists public.customer_saved_styles (
  id uuid primary key default gen_random_uuid(),
  shop_id bigint not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  style_id uuid not null references public.styles_showcase(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- The first production version of this table used customer_phone instead of a
-- durable customer foreign key. CREATE TABLE IF NOT EXISTS does not add new
-- columns to that legacy table, so explicitly upgrade it without deleting any
-- saved posts.
alter table public.customer_saved_styles
  add column if not exists customer_id uuid references public.customers(id) on delete cascade,
  add column if not exists customer_phone text;

update public.customer_saved_styles saved
set customer_id = (
  select customer.id
  from public.customers customer
  where customer.shop_id = saved.shop_id
    and right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
      = right(regexp_replace(coalesce(saved.customer_phone, ''), '\D', '', 'g'), 10)
    and length(right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)) = 10
  order by (customer.auth_user_id is not null) desc, customer.created_at
  limit 1
)
where saved.customer_id is null
  and length(right(regexp_replace(coalesce(saved.customer_phone, ''), '\D', '', 'g'), 10)) = 10;

-- Keep the oldest copy if the legacy phone-based table contains duplicates.
delete from public.customer_saved_styles duplicate
using public.customer_saved_styles keeper
where duplicate.customer_id is not null
  and keeper.customer_id = duplicate.customer_id
  and keeper.style_id = duplicate.style_id
  and (keeper.created_at, keeper.id) < (duplicate.created_at, duplicate.id);

create unique index if not exists customer_saved_styles_customer_style_uidx
  on public.customer_saved_styles(customer_id, style_id)
  where customer_id is not null;

create index if not exists customer_saved_styles_customer_created_idx
  on public.customer_saved_styles(customer_id, created_at desc);
create index if not exists store_orders_customer_created_idx
  on public.store_orders(customer_id, created_at desc);
create index if not exists appointments_customer_schedule_idx
  on public.appointments(customer_id, appointment_date desc, appointment_time desc);

alter table public.customer_saved_styles enable row level security;

drop policy if exists customer_saved_styles_self_read on public.customer_saved_styles;
create policy customer_saved_styles_self_read
  on public.customer_saved_styles for select to authenticated
  using (exists (
    select 1 from public.customers customer
    where customer.id = customer_saved_styles.customer_id
      and customer.auth_user_id = auth.uid()
  ));

drop policy if exists customer_saved_styles_self_insert on public.customer_saved_styles;
create policy customer_saved_styles_self_insert
  on public.customer_saved_styles for insert to authenticated
  with check (exists (
    select 1 from public.customers customer
    where customer.id = customer_saved_styles.customer_id
      and customer.auth_user_id = auth.uid()
  ));

drop policy if exists customer_saved_styles_self_delete on public.customer_saved_styles;
create policy customer_saved_styles_self_delete
  on public.customer_saved_styles for delete to authenticated
  using (exists (
    select 1 from public.customers customer
    where customer.id = customer_saved_styles.customer_id
      and customer.auth_user_id = auth.uid()
  ));

create or replace function public.get_current_customer_saved_styles()
returns table(style_id uuid, saved_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select saved.style_id, saved.created_at
  from public.customer_saved_styles saved
  join public.customers customer on customer.id = saved.customer_id
  where auth.uid() is not null
    and customer.auth_user_id = auth.uid()
  order by saved.created_at desc, saved.id;
$$;

create or replace function public.toggle_current_customer_saved_style(
  p_style_id uuid,
  p_shop_id bigint default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  linked_customer_id uuid;
  linked_shop_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select customer.id, customer.shop_id
    into linked_customer_id, linked_shop_id
  from public.customers customer
  where customer.auth_user_id = auth.uid()
  order by customer.created_at
  limit 1;

  if linked_customer_id is null then
    raise exception 'Verified customer profile not found';
  end if;

  if p_shop_id is not null and p_shop_id <> linked_shop_id then
    raise exception 'Style and customer shop do not match';
  end if;

  if not exists (
    select 1 from public.styles_showcase style
    where style.id = p_style_id
      and style.shop_id = linked_shop_id
      and style.is_published is true
  ) then
    raise exception 'Published style not found';
  end if;

  delete from public.customer_saved_styles saved
  where saved.customer_id = linked_customer_id
    and saved.style_id = p_style_id;
  if found then return false; end if;

  insert into public.customer_saved_styles(shop_id, customer_id, customer_phone, style_id)
  select linked_shop_id, linked_customer_id, customer.phone, p_style_id
  from public.customers customer
  where customer.id = linked_customer_id
    and not exists (
      select 1 from public.customer_saved_styles saved
      where saved.customer_id = linked_customer_id
        and saved.style_id = p_style_id
    );
  return true;
end;
$$;

-- Refresh-safe appointment history. Authorization is based only on auth.uid().
create or replace function public.get_current_customer_appointments()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(payload order by appointment_date desc, appointment_time desc, id), '[]'::jsonb)
  from (
    select
      appointment.id,
      appointment.appointment_date,
      appointment.appointment_time,
      jsonb_build_object(
        'id', appointment.id,
        'customer_id', appointment.customer_id,
        'customer_name', appointment.customer_name,
        'customer_phone', appointment.customer_phone,
        'staff_member_id', appointment.staff_member_id,
        'employee_name', coalesce(staff.name, 'Salon Professional'),
        'service_ids', appointment.service_ids,
        'appointment_date', appointment.appointment_date,
        'appointment_time', appointment.appointment_time,
        'status', appointment.status,
        'total', appointment.total,
        'notes', appointment.notes,
        'shop_id', appointment.shop_id
      ) payload
    from public.appointments appointment
    join public.customers customer on customer.id = appointment.customer_id
    left join public.staff_members staff on staff.id = appointment.staff_member_id
    where auth.uid() is not null
      and customer.auth_user_id = auth.uid()
  ) owned;
$$;

-- Refresh-safe store order history, including item snapshots.
create or replace function public.get_current_customer_orders()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(payload order by created_at desc, id), '[]'::jsonb)
  from (
    select
      store_order.id,
      store_order.created_at,
      jsonb_build_object(
        'id', store_order.id,
        'order_number', store_order.order_number,
        'customer_name', store_order.customer_name,
        'customer_phone', store_order.customer_phone,
        'delivery_type', store_order.delivery_type,
        'address', store_order.address,
        'subtotal_amount', coalesce(store_order.subtotal_amount, store_order.total_amount),
        'tax_amount', store_order.tax_amount,
        'fee_amount', store_order.fee_amount,
        'tax_details', store_order.tax_details,
        'fee_details', store_order.fee_details,
        'total_amount', store_order.total_amount,
        'payment_method', store_order.payment_method,
        'payment_status', store_order.payment_status,
        'order_status', store_order.order_status,
        'notes', store_order.notes,
        'created_at', store_order.created_at,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'product_id', item.product_id,
            'product_name', item.product_name,
            'product_image', item.product_image,
            'price', item.price,
            'quantity', item.quantity
          ) order by item.id)
          from public.store_order_items item
          where item.order_id = store_order.id
        ), '[]'::jsonb)
      ) payload
    from public.store_orders store_order
    join public.customers customer on customer.id = store_order.customer_id
    where auth.uid() is not null
      and customer.auth_user_id = auth.uid()
  ) owned;
$$;

revoke all on function public.get_current_customer_saved_styles() from public;
revoke all on function public.toggle_current_customer_saved_style(uuid, bigint) from public;
revoke all on function public.get_current_customer_appointments() from public;
revoke all on function public.get_current_customer_orders() from public;
revoke execute on function public.get_current_customer_saved_styles() from anon;
revoke execute on function public.toggle_current_customer_saved_style(uuid, bigint) from anon;
revoke execute on function public.get_current_customer_appointments() from anon;
revoke execute on function public.get_current_customer_orders() from anon;
grant execute on function public.get_current_customer_saved_styles() to authenticated;
grant execute on function public.toggle_current_customer_saved_style(uuid, bigint) to authenticated;
grant execute on function public.get_current_customer_appointments() to authenticated;
grant execute on function public.get_current_customer_orders() to authenticated;

notify pgrst, 'reload schema';
commit;
