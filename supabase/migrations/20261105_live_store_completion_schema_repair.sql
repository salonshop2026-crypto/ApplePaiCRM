-- Repair production schema drift required by the transactional order-status RPC.
-- Safe to rerun: schema changes, backfills, indexes and function replacement are idempotent.

begin;

alter table public.store_orders
  add column if not exists inventory_deducted_at timestamptz;

-- Historical completed orders must be treated as already accounted for. Never
-- deduct them again merely because this audit column was added after the fact.
update public.store_orders
set inventory_deducted_at = coalesce(updated_at, created_at, now())
where order_status = 'completed'
  and inventory_deducted_at is null;

alter table public.store_order_items
  add column if not exists shop_id bigint references public.shops(id) on delete cascade;

update public.store_order_items item
set shop_id = orders.shop_id
from public.store_orders orders
where orders.id = item.order_id
  and item.shop_id is null;

create index if not exists store_order_items_shop_order_idx
  on public.store_order_items(shop_id, order_id);

-- Recompile the RPC against the repaired row type and keep completion atomic.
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
  remaining_stock integer;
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
    return query
      select target_order.order_status, target_order.payment_status,
             target_order.inventory_deducted_at;
    return;
  end if;

  if target_order.order_status = 'cancelled' and p_status <> 'cancelled' then
    raise exception 'A cancelled order cannot be reopened';
  end if;

  if p_status = 'completed' then
    if not exists (select 1 from public.store_order_items where order_id = p_order_id) then
      raise exception 'Order has no items';
    end if;

    perform product.id
    from public.store_products product
    join public.store_order_items item on item.product_id = product.id
    where item.order_id = p_order_id
      and product.shop_id = target_order.shop_id
    order by product.id
    for update of product;

    for line in
      select item.product_id, item.product_name, sum(item.quantity)::integer quantity,
             product.inventory_item_id
      from public.store_order_items item
      left join public.store_products product on product.id = item.product_id
      where item.order_id = p_order_id
      group by item.product_id, item.product_name, product.inventory_item_id
    loop
      if line.product_id is null then
        raise exception 'Order item % is not linked to a product', line.product_name;
      end if;

      if line.inventory_item_id is not null then
        update public.inventory_items inventory
        set stock = inventory.stock - line.quantity,
            updated_at = now()
        where inventory.id = line.inventory_item_id
          and inventory.shop_id = target_order.shop_id
          and inventory.stock >= line.quantity
        returning stock into remaining_stock;
        if not found then
          raise exception 'Insufficient inventory stock for product %', line.product_name;
        end if;

        update public.store_products product
        set stock = remaining_stock,
            status = case when remaining_stock = 0 then 'out_of_stock' else product.status end,
            updated_at = now()
        where product.id = line.product_id
          and product.shop_id = target_order.shop_id;
      else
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
      end if;
    end loop;

    update public.store_orders
    set order_status = 'completed',
        payment_status = 'completed',
        inventory_deducted_at = now(),
        updated_at = now()
    where id = p_order_id
    returning * into target_order;
  else
    update public.store_orders
    set order_status = p_status,
        updated_at = now()
    where id = p_order_id
    returning * into target_order;
  end if;

  return query
    select target_order.order_status, target_order.payment_status,
           target_order.inventory_deducted_at;
end;
$$;

revoke all on function public.set_store_order_status(uuid, text) from public, anon;
grant execute on function public.set_store_order_status(uuid, text) to authenticated;

commit;
