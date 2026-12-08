-- Repair authenticated public store checkout and make order/inventory status
-- changes atomic and idempotent.
begin;

alter table public.store_orders
  add column if not exists inventory_restored_at timestamptz;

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
  new_id uuid := gen_random_uuid();
  new_number text := 'GSO-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(new_id::text, 1, 6));
  linked_customer_id uuid;
  verified_customer_name text;
  verified_customer_phone text;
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
  if auth.uid() is null then
    raise exception 'Sign in or create an account before placing an order';
  end if;
  if p_delivery_type <> 'pickup'
     or p_payment_method not in ('cash', 'card', 'upi')
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'Invalid store pickup order';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  -- Customer profiles are stored as either 10 digits or +91XXXXXXXXXX. Keep
  -- the authoritative final 10 digits instead of rejecting the +91 format.
  select customer.id,
         trim(customer.name),
         right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
    into linked_customer_id, verified_customer_name, verified_customer_phone
  from public.customers customer
  where customer.auth_user_id = auth.uid()
    and customer.shop_id = target_shop_id
  order by customer.created_at
  limit 1;

  if linked_customer_id is null
     or length(coalesce(verified_customer_name, '')) < 2
     or verified_customer_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'A complete verified customer profile is required before ordering';
  end if;

  create temporary table if not exists pg_temp.requested_order_items(
    product_id uuid primary key,
    quantity integer not null
  ) on commit drop;
  truncate pg_temp.requested_order_items;

  insert into pg_temp.requested_order_items(product_id, quantity)
  select item.product_id, sum(item.quantity)::integer
  from jsonb_to_recordset(p_items) item(product_id uuid, quantity integer)
  where item.product_id is not null and item.quantity between 1 and 100
  group by item.product_id;

  select count(*) into requested_count from pg_temp.requested_order_items;
  if requested_count <> jsonb_array_length(p_items) then
    raise exception 'Order contains duplicate or invalid items';
  end if;

  -- Lock the listings while validating the authoritative price and current
  -- availability so every persisted item snapshot belongs to this shop.
  perform product.id
  from public.store_products product
  join pg_temp.requested_order_items requested on requested.product_id = product.id
  where product.shop_id = target_shop_id
  order by product.id
  for update of product;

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
    where (shop_id is null or shop_id = target_shop_id)
      and is_active
      and (applies_to = 'all' or applies_to = 'pickup')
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

  insert into public.store_orders(
    id, shop_id, customer_id, order_number, customer_name, customer_phone,
    delivery_type, address, subtotal_amount, tax_amount, fee_amount,
    tax_details, fee_details, total_amount, payment_method, payment_status,
    order_status, notes, inventory_deducted_at, inventory_restored_at
  ) values (
    new_id, target_shop_id, linked_customer_id, new_number,
    verified_customer_name, verified_customer_phone, 'pickup', null,
    calc_subtotal, calc_taxes, calc_fees, tax_snapshot, fee_snapshot, calc_total,
    p_payment_method, 'pending', 'pending',
    nullif(trim(coalesce(p_notes, '')), ''), null, null
  );

  insert into public.store_order_items(
    order_id, shop_id, product_id, product_name, product_image, price, quantity
  )
  select new_id, target_shop_id, product.id, product.name, product.image,
         product.price, requested.quantity
  from pg_temp.requested_order_items requested
  join public.store_products product on product.id = requested.product_id
  where product.shop_id = target_shop_id;

  return query
  select new_id, new_number, calc_subtotal, calc_taxes, calc_fees, calc_total;
end;
$$;

revoke all on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from public;
revoke execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from anon;
grant execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) to authenticated;

create or replace function public.set_store_order_status(
  p_order_id uuid,
  p_status text
)
returns table(order_status text, payment_status text, inventory_deducted_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_order public.store_orders%rowtype;
  line record;
  remaining_stock numeric;
begin
  if p_status not in ('pending', 'accepted', 'processing', 'ready_for_pickup', 'completed', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select * into target_order
  from public.store_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  if auth.uid() is null or not coalesce(
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER'
        and target_order.shop_id = public.current_authorized_shop_id()),
    false
  ) then
    raise exception 'Not authorized for this order';
  end if;

  perform public.lock_inventory_branches(array[target_order.shop_id]);
  perform set_config('gspirit.inventory_action', 'store_completion', true);
  perform set_config('gspirit.inventory_request', p_order_id::text, true);

  if target_order.order_status = 'cancelled' then
    if p_status <> 'cancelled' then raise exception 'A cancelled order cannot be reopened'; end if;
    return query select target_order.order_status, target_order.payment_status, target_order.inventory_deducted_at;
    return;
  end if;

  if p_status = 'completed' then
    if target_order.inventory_restored_at is not null then
      raise exception 'A restored order cannot be completed';
    end if;
    if target_order.inventory_deducted_at is not null then
      if target_order.order_status <> 'completed' then
        raise exception 'Order inventory is already deducted with an inconsistent status';
      end if;
      return query select target_order.order_status, target_order.payment_status, target_order.inventory_deducted_at;
      return;
    end if;
    if not exists (select 1 from public.store_order_items where order_id = p_order_id) then
      raise exception 'Order has no items';
    end if;

    for line in
      select item.product_id, item.product_name, sum(item.quantity)::integer quantity,
             product.inventory_item_id
      from public.store_order_items item
      left join public.store_products product
        on product.id = item.product_id and product.shop_id = target_order.shop_id
      where item.order_id = p_order_id
      group by item.product_id, item.product_name, product.inventory_item_id
      order by item.product_id
    loop
      if line.product_id is null then
        raise exception 'Order item % is not linked to a product', line.product_name;
      end if;

      if line.inventory_item_id is not null then
        update public.inventory_items inventory
        set stock = inventory.stock - line.quantity, updated_at = now()
        where inventory.id = line.inventory_item_id
          and inventory.shop_id = target_order.shop_id
          and not inventory.is_archived
          and not inventory.stock_review_required
          and inventory.stock >= line.quantity
        returning inventory.stock into remaining_stock;
        if not found then
          raise exception 'Insufficient or unverified inventory for product %', line.product_name;
        end if;
      else
        update public.store_products product
        set stock = product.stock - line.quantity,
            status = case when product.stock - line.quantity = 0 then 'out_of_stock' else product.status end,
            updated_at = now()
        where product.id = line.product_id
          and product.shop_id = target_order.shop_id
          and product.stock >= line.quantity
        returning product.stock into remaining_stock;
        if not found then raise exception 'Insufficient stock for product %', line.product_name; end if;
      end if;
    end loop;

    update public.store_orders
    set order_status = 'completed',
        payment_status = 'completed',
        inventory_deducted_at = now(),
        inventory_restored_at = null,
        payment_collected_at = now(),
        updated_at = now()
    where id = p_order_id
    returning * into target_order;

  elsif p_status = 'cancelled' then
    -- Pending/processing orders have not changed inventory. A completed order
    -- can be cancelled once; its exact quantities are restored once.
    if target_order.inventory_deducted_at is not null
       and target_order.inventory_restored_at is null then
      for line in
        select item.product_id, item.product_name, sum(item.quantity)::integer quantity,
               product.inventory_item_id
        from public.store_order_items item
        left join public.store_products product
          on product.id = item.product_id and product.shop_id = target_order.shop_id
        where item.order_id = p_order_id
        group by item.product_id, item.product_name, product.inventory_item_id
        order by item.product_id
      loop
        if line.product_id is null then
          raise exception 'Order item % is not linked to a product', line.product_name;
        end if;

        if line.inventory_item_id is not null then
          update public.inventory_items inventory
          set stock = inventory.stock + line.quantity, updated_at = now()
          where inventory.id = line.inventory_item_id
            and inventory.shop_id = target_order.shop_id
            and not inventory.is_archived;
          if not found then raise exception 'Linked inventory missing for product %', line.product_name; end if;
        else
          update public.store_products product
          set stock = product.stock + line.quantity,
              status = case when product.status = 'out_of_stock' then 'active' else product.status end,
              updated_at = now()
          where product.id = line.product_id and product.shop_id = target_order.shop_id;
          if not found then raise exception 'Store product missing for %', line.product_name; end if;
        end if;
      end loop;
    end if;

    update public.store_orders
    set order_status = 'cancelled',
        payment_status = case when payment_status = 'completed' then 'pending' else payment_status end,
        inventory_restored_at = case
          when inventory_deducted_at is not null then coalesce(inventory_restored_at, now())
          else inventory_restored_at
        end,
        payment_collected_at = case when payment_status = 'completed' then null else payment_collected_at end,
        updated_at = now()
    where id = p_order_id
    returning * into target_order;

  else
    if target_order.order_status = 'completed' then
      raise exception 'A completed order can only remain completed or be cancelled';
    end if;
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

-- Customers may cancel only their own pending order. No inventory is restored
-- here because public order creation does not reserve/deduct stock.
create or replace function public.cancel_current_customer_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;

  update public.store_orders orders
  set order_status = 'cancelled', updated_at = now()
  where orders.id = p_order_id
    and orders.order_status = 'pending'
    and orders.inventory_deducted_at is null
    and exists (
      select 1
      from public.customers customer
      where customer.id = orders.customer_id
        and customer.auth_user_id = auth.uid()
    );
  if not found then raise exception 'Order is not cancellable by this customer'; end if;
  return true;
end;
$$;

revoke all on function public.cancel_current_customer_order(uuid) from public, anon;
grant execute on function public.cancel_current_customer_order(uuid) to authenticated;

-- Protect the new restoration audit marker alongside the existing status and
-- collection fields from direct browser writes.
create or replace function public.guard_store_collection_date()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.payment_status = 'completed'
         or new.payment_collected_at is not null
         or new.inventory_deducted_at is not null
         or new.inventory_restored_at is not null then
        raise exception 'Use the store order operation';
      end if;
    elsif new.payment_status is distinct from old.payment_status
       or new.payment_collected_at is distinct from old.payment_collected_at
       or new.inventory_deducted_at is distinct from old.inventory_deducted_at
       or new.inventory_restored_at is distinct from old.inventory_restored_at
       or new.order_status is distinct from old.order_status then
      raise exception 'Use the store order operation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists store_collection_date_guard on public.store_orders;
create trigger store_collection_date_guard
before insert or update on public.store_orders
for each row execute function public.guard_store_collection_date();

notify pgrst, 'reload schema';
commit;
