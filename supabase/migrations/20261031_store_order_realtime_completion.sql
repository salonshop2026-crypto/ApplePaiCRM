-- Public store orders: reliable realtime delivery and completion-time stock deduction.
-- Safe to apply after 20261030_live_integration_drift_repair.sql.

begin;

alter table public.store_orders
  add column if not exists inventory_deducted_at timestamptz;

-- Existing completed orders predate this workflow and may already have affected stock.
-- Mark them accounted for so applying this migration can never deduct them again.
update public.store_orders
set inventory_deducted_at = coalesce(updated_at, created_at, now())
where order_status = 'completed' and inventory_deducted_at is null;

alter table public.store_order_items
  add column if not exists shop_id bigint references public.shops(id) on delete cascade;

update public.store_order_items item
set shop_id = orders.shop_id
from public.store_orders orders
where orders.id = item.order_id and item.shop_id is null;

create index if not exists store_order_items_shop_order_idx
  on public.store_order_items(shop_id, order_id);

-- Public order creation remains one transaction, but stock is only validated here.
-- Stock is deducted later by set_store_order_status(..., 'completed').
create or replace function public.create_public_store_order(
  p_customer_name text, p_customer_phone text, p_delivery_type text,
  p_address text, p_payment_method text, p_notes text, p_items jsonb
)
returns table(
  order_id uuid, order_number text, subtotal_amount numeric,
  tax_amount numeric, fee_amount numeric, total_amount numeric
)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  new_id uuid := gen_random_uuid();
  new_number text := 'GSO-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(new_id::text, 1, 6));
  linked_customer_id uuid;
  requested_count integer;
  matched_count integer;
  calc_subtotal numeric(12,2) := 0;
  calc_taxes numeric(12,2) := 0;
  calc_fees numeric(12,2) := 0;
  calc_total numeric(12,2) := 0;
  tax_snapshot jsonb := '[]'::jsonb;
  fee_snapshot jsonb := '[]'::jsonb;
  cfg record;
  component numeric(12,2);
begin
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g') !~ '^[6-9][0-9]{9}$'
     or p_delivery_type not in ('pickup', 'delivery')
     or p_payment_method not in ('cash', 'card', 'upi')
     or (p_delivery_type = 'delivery' and length(trim(coalesce(p_address, ''))) < 5)
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Invalid public store order';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  create temporary table if not exists pg_temp.requested_order_items(
    product_id uuid primary key, quantity integer not null
  ) on commit drop;
  truncate pg_temp.requested_order_items;
  insert into pg_temp.requested_order_items(product_id, quantity)
  select x.product_id, sum(x.quantity)::integer
  from jsonb_to_recordset(p_items) x(product_id uuid, quantity integer)
  where x.product_id is not null and x.quantity between 1 and 100
  group by x.product_id;

  select count(*) into requested_count from pg_temp.requested_order_items;
  if requested_count <> jsonb_array_length(p_items) then
    raise exception 'Order contains duplicate or invalid items';
  end if;

  select count(*), coalesce(sum(product.price * requested.quantity), 0)
    into matched_count, calc_subtotal
  from pg_temp.requested_order_items requested
  join public.store_products product on product.id = requested.product_id
  where product.shop_id = target_shop_id
    and product.status = 'active'
    and product.stock >= requested.quantity;

  if requested_count = 0 or matched_count <> requested_count or calc_subtotal <= 0 then
    raise exception 'One or more products are unavailable or have insufficient stock';
  end if;

  for cfg in
    select name, type, rate, applies_to
    from public.store_tax_fee_configs
    where (shop_id is null or shop_id = target_shop_id) and is_active
      and (applies_to = 'all' or applies_to = p_delivery_type)
    order by created_at
  loop
    if cfg.type = 'tax_percentage' then
      component := round(calc_subtotal * cfg.rate / 100.0, 2);
      calc_taxes := calc_taxes + component;
      tax_snapshot := tax_snapshot || jsonb_build_object('name', cfg.name, 'rate', cfg.rate, 'amount', component);
    else
      component := round(cfg.rate, 2);
      calc_fees := calc_fees + component;
      fee_snapshot := fee_snapshot || jsonb_build_object('name', cfg.name, 'amount', component);
    end if;
  end loop;
  calc_total := calc_subtotal + calc_taxes + calc_fees;

  if auth.uid() is not null then
    select customer.id into linked_customer_id
    from public.customers customer
    where customer.auth_user_id = auth.uid() and customer.shop_id = target_shop_id
    limit 1;
  end if;

  insert into public.store_orders(
    id, shop_id, customer_id, order_number, customer_name, customer_phone,
    delivery_type, address, subtotal_amount, tax_amount, fee_amount,
    tax_details, fee_details, total_amount, payment_method, payment_status,
    order_status, notes, inventory_deducted_at
  ) values (
    new_id, target_shop_id, linked_customer_id, new_number, trim(p_customer_name),
    regexp_replace(p_customer_phone, '\D', '', 'g'), p_delivery_type,
    case when p_delivery_type = 'delivery' then trim(p_address) end,
    calc_subtotal, calc_taxes, calc_fees, tax_snapshot, fee_snapshot, calc_total,
    p_payment_method, 'pending', 'pending', nullif(trim(coalesce(p_notes, '')), ''), null
  );

  insert into public.store_order_items(
    order_id, shop_id, product_id, product_name, product_image, price, quantity
  )
  select new_id, target_shop_id, product.id, product.name, product.image, product.price, requested.quantity
  from pg_temp.requested_order_items requested
  join public.store_products product on product.id = requested.product_id
  where product.shop_id = target_shop_id;

  return query select new_id, new_number, calc_subtotal, calc_taxes, calc_fees, calc_total;
end;
$$;

revoke all on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

-- One authorized transaction controls every status transition. Completion locks
-- the order and product rows, validates all quantities, and deducts exactly once.
create or replace function public.set_store_order_status(
  p_order_id uuid,
  p_status text
)
returns table(order_status text, payment_status text, inventory_deducted_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target_order public.store_orders%rowtype;
  line record;
begin
  if p_status not in ('pending', 'accepted', 'processing', 'ready_for_pickup', 'completed', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select * into target_order
  from public.store_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  if not (
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER'
        and target_order.shop_id = public.current_authorized_shop_id())
  ) then
    raise exception 'Not authorized to manage this order';
  end if;

  if target_order.order_status = 'completed' then
    if target_order.inventory_deducted_at is null then
      raise exception 'Completed order is missing its inventory audit marker';
    end if;
    if p_status <> 'completed' then
      raise exception 'A completed order cannot be moved to another status';
    end if;
    return query select target_order.order_status, target_order.payment_status, target_order.inventory_deducted_at;
    return;
  end if;

  if target_order.order_status = 'cancelled' and p_status <> 'cancelled' then
    raise exception 'A cancelled order cannot be reopened';
  end if;

  if p_status = 'completed' then
    if not exists (select 1 from public.store_order_items where order_id = p_order_id) then
      raise exception 'Order has no items';
    end if;

    -- Lock every referenced product before performing any deduction.
    perform product.id
    from public.store_products product
    join public.store_order_items item on item.product_id = product.id
    where item.order_id = p_order_id and product.shop_id = target_order.shop_id
    order by product.id
    for update of product;

    for line in
      select item.product_id, item.product_name, sum(item.quantity)::integer quantity
      from public.store_order_items item
      where item.order_id = p_order_id
      group by item.product_id, item.product_name
    loop
      if line.product_id is null then
        raise exception 'Order item % is not linked to a product', line.product_name;
      end if;
      update public.store_products product
      set stock = product.stock - line.quantity,
          status = case when product.stock - line.quantity = 0 then 'out_of_stock' else product.status end,
          updated_at = now()
      where product.id = line.product_id
        and product.shop_id = target_order.shop_id
        and product.stock >= line.quantity;
      if not found then
        raise exception 'Insufficient stock for product %', line.product_name;
      end if;
    end loop;

    update public.store_orders
    set order_status = 'completed', payment_status = 'completed',
        inventory_deducted_at = now(), updated_at = now()
    where id = p_order_id
    returning * into target_order;
  else
    update public.store_orders
    set order_status = p_status, updated_at = now()
    where id = p_order_id
    returning * into target_order;
  end if;

  return query select target_order.order_status, target_order.payment_status, target_order.inventory_deducted_at;
end;
$$;

revoke all on function public.set_store_order_status(uuid, text) from public, anon;
grant execute on function public.set_store_order_status(uuid, text) to authenticated;

-- Cancellation no longer restores stock because pending orders do not deduct it.
create or replace function public.cancel_current_customer_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.store_orders orders
  set order_status = 'cancelled', updated_at = now()
  where orders.id = p_order_id and orders.order_status = 'pending'
    and orders.inventory_deducted_at is null
    and exists (
      select 1 from public.customers customer
      where customer.id = orders.customer_id and customer.auth_user_id = auth.uid()
    );
  if not found then raise exception 'Order is not cancellable by this customer'; end if;
  return true;
end;
$$;

revoke all on function public.cancel_current_customer_order(uuid) from public, anon;
grant execute on function public.cancel_current_customer_order(uuid) to authenticated;

-- Ensure the three tables that drive the store UI publish change events.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_orders') then
    alter publication supabase_realtime add table public.store_orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_order_items') then
    alter publication supabase_realtime add table public.store_order_items;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_products') then
    alter publication supabase_realtime add table public.store_products;
  end if;
end $$;

commit;
