-- SALONIQ transactional public-order and cancellation RPCs.
-- PREPARED ONLY: do not apply without separate explicit approval.
-- Requires 20261027_multi_shop_authorization.sql.

begin;

-- ============================================================================
-- 1. STORE TAX AND FEE CONFIGURATIONS TABLE
-- ============================================================================

create table if not exists public.store_tax_fee_configs (
  id uuid primary key default gen_random_uuid(),
  shop_id bigint references public.shops(id) on delete cascade,
  name text not null,
  type text not null check (type in ('tax_percentage', 'fixed_fee')),
  rate numeric(10,2) not null check (rate >= 0),
  applies_to text not null default 'all' check (applies_to in ('all', 'delivery', 'pickup')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Seed initial default configurations if none exist
insert into public.store_tax_fee_configs (name, type, rate, applies_to, is_active)
select 'GST', 'tax_percentage', 18.00, 'all', true
where not exists (select 1 from public.store_tax_fee_configs where name = 'GST');

insert into public.store_tax_fee_configs (name, type, rate, applies_to, is_active)
select 'Delivery Fee', 'fixed_fee', 50.00, 'delivery', true
where not exists (select 1 from public.store_tax_fee_configs where name = 'Delivery Fee');

alter table public.store_tax_fee_configs enable row level security;
revoke all on public.store_tax_fee_configs from anon, public;
grant select, insert, update, delete on public.store_tax_fee_configs to authenticated;

drop policy if exists store_tax_fee_configs_admin_all on public.store_tax_fee_configs;
create policy store_tax_fee_configs_admin_all on public.store_tax_fee_configs for all to authenticated
  using (public.is_admin() or (public.get_auth_user_role() in ('ADMIN', 'MANAGER')))
  with check (public.is_admin() or (public.get_auth_user_role() in ('ADMIN', 'MANAGER')));

-- ============================================================================
-- 2. STORE ORDERS TABLE ENHANCEMENTS
-- ============================================================================

alter table public.store_orders
  add column if not exists subtotal_amount numeric(12,2),
  add column if not exists tax_amount numeric(12,2) default 0,
  add column if not exists fee_amount numeric(12,2) default 0,
  add column if not exists tax_details jsonb default '[]'::jsonb,
  add column if not exists fee_details jsonb default '[]'::jsonb;

do $$
begin
  alter table public.store_orders drop constraint if exists store_orders_order_status_check;
  alter table public.store_orders add constraint store_orders_order_status_check
    check (order_status in ('pending', 'accepted', 'processing', 'ready_for_pickup', 'completed', 'cancelled'));
exception when others then
  null;
end $$;

-- ============================================================================
-- 3. RPC: GET PUBLIC STORE TAX AND FEE CONFIGURATIONS
-- ============================================================================

create or replace function public.get_public_store_tax_fee_configs()
returns table(
  id uuid,
  name text,
  type text,
  rate numeric,
  applies_to text,
  is_active boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
begin
  target_shop_id := public.resolve_public_catalog_shop_id();
  return query
  select c.id, c.name, c.type, c.rate, c.applies_to, c.is_active
  from public.store_tax_fee_configs c
  where c.is_active = true
    and (c.shop_id is null or c.shop_id = target_shop_id)
  order by c.created_at asc;
end;
$$;

revoke all on function public.get_public_store_tax_fee_configs() from public;
grant execute on function public.get_public_store_tax_fee_configs() to anon, authenticated;

-- ============================================================================
-- 4. RPC: CREATE PUBLIC STORE ORDER (WITH TAXES, FEES & SNAPSHOTS)
-- ============================================================================

create or replace function public.create_public_store_order(
  p_customer_name text,
  p_customer_phone text,
  p_delivery_type text,
  p_address text,
  p_payment_method text,
  p_notes text,
  p_items jsonb
)
returns table(
  order_id uuid,
  order_number text,
  subtotal_amount numeric,
  tax_amount numeric,
  fee_amount numeric,
  total_amount numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  new_order_id uuid := gen_random_uuid();
  new_order_number text := 'GSO-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(new_order_id::text, 1, 6));
  calc_subtotal numeric(12,2) := 0;
  calc_tax numeric(12,2) := 0;
  calc_fee numeric(12,2) := 0;
  calc_total numeric(12,2) := 0;
  tax_snapshots jsonb := '[]'::jsonb;
  fee_snapshots jsonb := '[]'::jsonb;
  cfg record;
  cfg_tax_amount numeric(12,2);
  cfg_fee_amount numeric(12,2);
  requested_count integer;
  matched_count integer;
  item record;
begin
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or length(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g')) < 10 then
    raise exception 'A valid customer name and 10-digit phone number are required';
  end if;
  if p_delivery_type not in ('pickup', 'delivery') then
    raise exception 'Invalid delivery type';
  end if;
  if p_delivery_type = 'delivery' and length(trim(coalesce(p_address, ''))) < 5 then
    raise exception 'A delivery address is required';
  end if;
  if p_payment_method not in ('cash', 'card', 'upi') then
    raise exception 'Invalid payment method';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 items';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  create temporary table if not exists pg_temp.requested_order_items (
    product_id uuid primary key,
    quantity integer not null
  ) on commit drop;
  truncate pg_temp.requested_order_items;

  insert into pg_temp.requested_order_items(product_id, quantity)
  select parsed.product_id, sum(parsed.quantity)::integer
  from jsonb_to_recordset(p_items) as parsed(product_id uuid, quantity integer)
  where parsed.product_id is not null and parsed.quantity > 0 and parsed.quantity <= 100
  group by parsed.product_id;

  select count(*) into requested_count from pg_temp.requested_order_items;
  if requested_count = 0 then
    raise exception 'Order contains no valid items';
  end if;

  select count(*), coalesce(sum(p.price * r.quantity), 0)
    into matched_count, calc_subtotal
  from pg_temp.requested_order_items r
  join public.store_products p on p.id = r.product_id
  where p.shop_id = target_shop_id
    and p.status = 'active'
    and p.stock >= r.quantity;

  if matched_count <> requested_count or calc_subtotal <= 0 then
    raise exception 'One or more products are unavailable, invalid, or have insufficient stock';
  end if;

  -- Authoritatively calculate taxes and fees based on active configurations
  for cfg in
    select name, type, rate, applies_to
    from public.store_tax_fee_configs
    where is_active = true
      and (shop_id is null or shop_id = target_shop_id)
      and (applies_to = 'all' or applies_to = p_delivery_type)
    order by created_at asc
  loop
    if cfg.type = 'tax_percentage' then
      cfg_tax_amount := round((calc_subtotal * (cfg.rate / 100.0)), 2);
      calc_tax := calc_tax + cfg_tax_amount;
      tax_snapshots := tax_snapshots || jsonb_build_object(
        'name', cfg.name,
        'rate', cfg.rate,
        'amount', cfg_tax_amount
      );
    elsif cfg.type = 'fixed_fee' then
      cfg_fee_amount := round(cfg.rate, 2);
      calc_fee := calc_fee + cfg_fee_amount;
      fee_snapshots := fee_snapshots || jsonb_build_object(
        'name', cfg.name,
        'amount', cfg_fee_amount
      );
    end if;
  end loop;

  calc_total := calc_subtotal + calc_tax + calc_fee;

  -- Insert order with frozen breakdown
  insert into public.store_orders (
    id, shop_id, order_number, customer_name, customer_phone,
    delivery_type, address, subtotal_amount, tax_amount, fee_amount,
    tax_details, fee_details, total_amount, payment_method,
    payment_status, order_status, notes
  ) values (
    new_order_id, target_shop_id, new_order_number, trim(p_customer_name), trim(p_customer_phone),
    p_delivery_type, case when p_delivery_type = 'delivery' then trim(p_address) else null end,
    calc_subtotal, calc_tax, calc_fee,
    tax_snapshots, fee_snapshots, calc_total, p_payment_method,
    'pending', 'pending', nullif(trim(p_notes), '')
  );

  insert into public.store_order_items (
    order_id, product_id, product_name, product_image, price, quantity
  )
  select new_order_id, p.id, p.name, p.image, p.price, r.quantity
  from pg_temp.requested_order_items r
  join public.store_products p on p.id = r.product_id
  where p.shop_id = target_shop_id;

  for item in select product_id, quantity from pg_temp.requested_order_items loop
    update public.store_products
       set stock = stock - item.quantity,
           status = case when stock - item.quantity = 0 then 'out_of_stock' else status end,
           updated_at = now()
     where id = item.product_id
       and shop_id = target_shop_id
       and status = 'active'
       and stock >= item.quantity;
    if not found then
      raise exception 'Inventory changed while the order was being placed';
    end if;
  end loop;

  return query select new_order_id, new_order_number, calc_subtotal, calc_tax, calc_fee, calc_total;
end;
$$;

revoke all on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

-- ============================================================================
-- 5. RPC: CANCEL PUBLIC STORE ORDER (CUSTOMER CANCELLATION RESTRICTION)
-- ============================================================================

create or replace function public.cancel_public_store_order(
  p_order_id uuid,
  p_customer_phone text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ord record;
  clean_phone text;
  item record;
begin
  clean_phone := right(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), 10);
  if length(clean_phone) < 10 then
    raise exception 'A valid 10-digit customer phone number is required';
  end if;

  select id, customer_phone, order_status, shop_id
    into ord
  from public.store_orders
  where id = p_order_id;

  if not found then
    raise exception 'Order not found';
  end if;

  if right(regexp_replace(coalesce(ord.customer_phone, ''), '\D', '', 'g'), 10) <> clean_phone then
    raise exception 'Unauthorized: This order does not belong to the provided phone number';
  end if;

  -- Enforce cancellation rule: customers can cancel ONLY when order_status is 'pending'
  if ord.order_status <> 'pending' then
    raise exception 'Order cannot be cancelled because it has already been accepted or processed by the salon';
  end if;

  update public.store_orders
     set order_status = 'cancelled',
         notes = concat(coalesce(notes, ''), case when notes is null or notes = '' then '' else ' | ' end, 'Cancelled by customer on ' || to_char(now(), 'YYYY-MM-DD HH24:MI')),
         updated_at = now()
   where id = p_order_id;

  -- Restore product inventory
  for item in
    select product_id, quantity
    from public.store_order_items
    where order_id = p_order_id and product_id is not null
  loop
    update public.store_products
       set stock = stock + item.quantity,
           status = case when status = 'out_of_stock' and stock + item.quantity > 0 then 'active' else status end,
           updated_at = now()
     where id = item.product_id;
  end loop;

  return true;
end;
$$;

revoke all on function public.cancel_public_store_order(uuid, text) from public;
grant execute on function public.cancel_public_store_order(uuid, text) to anon, authenticated;

-- ============================================================================
-- 6. RPC: GET PUBLIC CUSTOMER ORDERS (BY PHONE)
-- ============================================================================

create or replace function public.get_public_customer_orders(p_customer_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  clean_phone text;
  result jsonb;
begin
  clean_phone := right(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), 10);
  if length(clean_phone) < 10 then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(order_json order by (order_json->>'created_at') desc), '[]'::jsonb)
  into result
  from (
    select jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'customer_name', o.customer_name,
      'customer_phone', o.customer_phone,
      'delivery_type', o.delivery_type,
      'address', o.address,
      'subtotal_amount', coalesce(o.subtotal_amount, o.total_amount),
      'tax_amount', coalesce(o.tax_amount, 0),
      'fee_amount', coalesce(o.fee_amount, 0),
      'tax_details', coalesce(o.tax_details, '[]'::jsonb),
      'fee_details', coalesce(o.fee_details, '[]'::jsonb),
      'total_amount', o.total_amount,
      'payment_method', o.payment_method,
      'payment_status', o.payment_status,
      'order_status', o.order_status,
      'notes', o.notes,
      'created_at', o.created_at,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'product_id', i.product_id,
          'product_name', i.product_name,
          'product_image', i.product_image,
          'price', i.price,
          'quantity', i.quantity
        ))
        from public.store_order_items i
        where i.order_id = o.id
      ), '[]'::jsonb)
    ) as order_json
    from public.store_orders o
    where right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10) = clean_phone
  ) sub;

  return result;
end;
$$;

revoke all on function public.get_public_customer_orders(text) from public;
grant execute on function public.get_public_customer_orders(text) to anon, authenticated;

-- ============================================================================
-- 7. RPC: CANCEL PUBLIC APPOINTMENT (CUSTOMER CANCELLATION RESTRICTION)
-- ============================================================================

create or replace function public.cancel_public_appointment(
  p_appointment_id uuid,
  p_customer_phone text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  apt record;
  clean_phone text;
begin
  clean_phone := right(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), 10);
  if length(clean_phone) < 10 then
    raise exception 'A valid 10-digit customer phone number is required';
  end if;

  select id, customer_phone, status, notes
    into apt
  from public.appointments
  where id = p_appointment_id;

  if not found then
    raise exception 'Appointment not found';
  end if;

  if right(regexp_replace(coalesce(apt.customer_phone, ''), '\D', '', 'g'), 10) <> clean_phone then
    raise exception 'Unauthorized: This appointment does not belong to the provided phone number';
  end if;

  if apt.status = 'cancelled' then
    raise exception 'Appointment is already cancelled';
  end if;

  if apt.status = 'completed' then
    raise exception 'Completed appointments cannot be cancelled';
  end if;

  if apt.status <> 'scheduled' then
    raise exception 'This appointment cannot be cancelled';
  end if;

  update public.appointments
     set status = 'cancelled',
         notes = concat(coalesce(notes, ''), case when notes is null or notes = '' then '' else ' | ' end, 'Cancelled by customer on ' || to_char(now(), 'YYYY-MM-DD HH24:MI')),
         updated_at = now()
   where id = p_appointment_id;

  return true;
end;
$$;

revoke all on function public.cancel_public_appointment(uuid, text) from public;
grant execute on function public.cancel_public_appointment(uuid, text) to anon, authenticated;

commit;
