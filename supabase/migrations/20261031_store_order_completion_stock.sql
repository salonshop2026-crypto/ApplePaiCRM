alter table public.store_orders
  add column if not exists stock_deducted_at timestamptz;

-- Orders created before this change already reduced stock at checkout. Mark active
-- legacy orders so completion does not deduct them a second time.
update public.store_orders
set stock_deducted_at = coalesce(updated_at, created_at, now())
where order_status <> 'cancelled' and stock_deducted_at is null;

-- The deployed public-order RPC previously deducted stock when the order was
-- placed. Remove only that block; order creation still validates and snapshots
-- the selected products. This works for both already-deployed and fresh schemas.
do $$
declare
  function_definition text;
  updated_definition text;
begin
  if to_regprocedure('public.create_public_store_order(text,text,text,text,text,text,jsonb)') is null then
    raise exception 'create_public_store_order function is required before changing stock timing';
  end if;
  function_definition := pg_get_functiondef('public.create_public_store_order(text,text,text,text,text,text,jsonb)'::regprocedure);
  updated_definition := replace(function_definition, $stock_deduction$
  for line in select product_id, quantity from pg_temp.requested_order_items loop
    update public.store_products set stock = stock - line.quantity,
      status = case when stock - line.quantity = 0 then 'out_of_stock' else status end,
      updated_at = now()
    where id = line.product_id and shop_id = target_shop_id
      and status = 'active' and stock >= line.quantity;
    if not found then raise exception 'Inventory changed while the order was being placed'; end if;
  end loop;
$stock_deduction$, '');
  if updated_definition <> function_definition then
    execute updated_definition;
  end if;
end $$;

create or replace function public.admin_update_store_order_status(
  p_order_id uuid,
  p_order_status text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  order_row public.store_orders%rowtype;
  item_row record;
  stock_adjustment text := 'none';
begin
  if not (public.is_global_admin() or
    (public.get_auth_user_role() = 'MANAGER'
      and public.current_authorized_shop_id() is not null)) then
    raise exception 'You are not allowed to update order statuses';
  end if;
  if p_order_status not in ('pending', 'accepted', 'processing', 'ready_for_pickup', 'completed', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select * into order_row from public.store_orders
  where id = p_order_id
    and (public.is_global_admin() or shop_id = public.current_authorized_shop_id())
  for update;
  if not found then raise exception 'Order not found for the authorized branch'; end if;

  if p_order_status = 'completed' and order_row.order_status <> 'completed'
     and order_row.stock_deducted_at is null then
    for item_row in
      select product_id, sum(quantity)::integer as quantity
      from public.store_order_items
      where order_id = p_order_id and product_id is not null
      group by product_id
      order by product_id
    loop
      update public.store_products
      set stock = stock - item_row.quantity,
          status = case when stock - item_row.quantity = 0 then 'out_of_stock' else status end,
          updated_at = now()
      where id = item_row.product_id and shop_id = order_row.shop_id
        and status = 'active' and stock >= item_row.quantity;
      if not found then
        raise exception 'Insufficient product stock to complete this order';
      end if;
    end loop;
    update public.store_orders set stock_deducted_at = now() where id = p_order_id;
    stock_adjustment := 'deducted';
  elsif order_row.stock_deducted_at is not null and
      ((order_row.order_status = 'completed' and p_order_status <> 'completed') or p_order_status = 'cancelled') then
    for item_row in
      select product_id, sum(quantity)::integer as quantity
      from public.store_order_items
      where order_id = p_order_id and product_id is not null
      group by product_id
      order by product_id
    loop
      update public.store_products
      set stock = stock + item_row.quantity,
          status = case when status = 'out_of_stock' then 'active' else status end,
          updated_at = now()
      where id = item_row.product_id and shop_id = order_row.shop_id;
    end loop;
    update public.store_orders set stock_deducted_at = null where id = p_order_id;
    stock_adjustment := 'restored';
  end if;

  update public.store_orders
  set order_status = p_order_status,
      payment_status = case when p_order_status = 'completed' then 'completed' else payment_status end,
      updated_at = now()
  where id = p_order_id;

  return jsonb_build_object('success', true, 'order_status', p_order_status, 'stock_adjustment', stock_adjustment);
end;
$$;

revoke all on function public.admin_update_store_order_status(uuid,text) from public, anon;
grant execute on function public.admin_update_store_order_status(uuid,text) to authenticated;

-- Pending orders cancelled by their owner restore stock only if they were
-- created before the completion-time stock workflow and still carry a marker.
create or replace function public.cancel_current_customer_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  order_row public.store_orders%rowtype;
  item_row record;
  restored_stock boolean := false;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select o.* into order_row
  from public.store_orders o
  join public.customers c on c.id = o.customer_id
  where o.id = p_order_id and c.auth_user_id = auth.uid() and o.order_status = 'pending'
  for update of o;
  if not found then raise exception 'Order is not cancellable by this customer'; end if;

  if order_row.stock_deducted_at is not null then
    for item_row in
      select product_id, sum(quantity)::integer as quantity
      from public.store_order_items
      where order_id = p_order_id and product_id is not null
      group by product_id
    loop
      update public.store_products
      set stock = stock + item_row.quantity,
          status = case when status = 'out_of_stock' then 'active' else status end,
          updated_at = now()
      where id = item_row.product_id and shop_id = order_row.shop_id;
    end loop;
    restored_stock := true;
  end if;

  update public.store_orders
  set order_status = 'cancelled', stock_deducted_at = null, updated_at = now()
  where id = p_order_id;
  return restored_stock;
end;
$$;

revoke all on function public.cancel_current_customer_order(uuid) from public, anon;
grant execute on function public.cancel_current_customer_order(uuid) to authenticated;
