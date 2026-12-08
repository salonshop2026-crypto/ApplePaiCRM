-- Link public store listings to branch inventory and deduct linked inventory on completion.

begin;

alter table public.store_products
  add column if not exists inventory_item_id uuid references public.inventory_items(id) on delete set null;

create unique index if not exists store_products_shop_inventory_unique
  on public.store_products(shop_id, inventory_item_id)
  where inventory_item_id is not null;

create index if not exists store_products_inventory_item_idx
  on public.store_products(inventory_item_id)
  where inventory_item_id is not null;

create or replace function public.sync_linked_store_product_stock()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  update public.store_products product
  set stock = new.stock,
      status = case
        when new.stock = 0 and product.status = 'active' then 'out_of_stock'
        when new.stock > 0 and product.status = 'out_of_stock' then 'active'
        else product.status
      end,
      updated_at = now()
  where product.inventory_item_id = new.id and product.shop_id = new.shop_id;
  return new;
end;
$$;

drop trigger if exists inventory_items_sync_store_stock on public.inventory_items;
create trigger inventory_items_sync_store_stock
after update of stock on public.inventory_items
for each row execute function public.sync_linked_store_product_stock();

-- Publish a store listing from either a persisted inventory row or a legacy
-- local inventory item. Legacy items are first materialized in inventory_items
-- so every public listing always has a real, deductible inventory UUID.
create or replace function public.publish_store_product_from_inventory(
  p_shop_id bigint,
  p_inventory_item_id text,
  p_name text,
  p_category text,
  p_brand text,
  p_sku text,
  p_unit text,
  p_stock integer,
  p_cost numeric,
  p_price numeric,
  p_image text,
  p_description text,
  p_status text
)
returns public.store_products
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  resolved_inventory_id uuid;
  published_product public.store_products%rowtype;
begin
  if not (
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER' and p_shop_id = public.current_authorized_shop_id())
  ) then
    raise exception 'Not authorized to publish products for this shop';
  end if;

  if nullif(trim(p_name), '') is null then raise exception 'Product name is required'; end if;
  if coalesce(p_stock, 0) < 0 then raise exception 'Inventory stock cannot be negative'; end if;
  if coalesce(p_price, 0) < 0 then raise exception 'Product price cannot be negative'; end if;
  if p_status not in ('active', 'out_of_stock', 'draft') then raise exception 'Invalid product status'; end if;

  if coalesce(p_inventory_item_id, '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    select id into resolved_inventory_id from public.inventory_items
    where id = p_inventory_item_id::uuid and shop_id = p_shop_id;
  end if;

  if resolved_inventory_id is null and nullif(trim(coalesce(p_sku, '')), '') is not null then
    select id into resolved_inventory_id from public.inventory_items
    where shop_id = p_shop_id and lower(sku) = lower(trim(p_sku))
    order by created_at limit 1;
  end if;

  if resolved_inventory_id is null then
    insert into public.inventory_items(
      shop_id, name, category, brand, sku, unit, stock, in_use_stock,
      min_threshold, price, cost, image, description
    ) values (
      p_shop_id, trim(p_name), coalesce(nullif(trim(p_category), ''), 'Other'),
      coalesce(trim(p_brand), ''), coalesce(nullif(trim(p_sku), ''), 'SKU-' || upper(substr(gen_random_uuid()::text, 1, 8))),
      coalesce(nullif(trim(p_unit), ''), 'pcs'), coalesce(p_stock, 0), 0, 0,
      coalesce(p_price, 0), coalesce(p_cost, 0), nullif(trim(coalesce(p_image, '')), ''),
      nullif(trim(coalesce(p_description, '')), '')
    ) returning id into resolved_inventory_id;
  end if;

  insert into public.store_products(
    shop_id, inventory_item_id, name, category, brand, price, stock, image, description, status
  )
  select p_shop_id, inventory.id, trim(p_name), coalesce(nullif(trim(p_category), ''), inventory.category),
         coalesce(nullif(trim(p_brand), ''), inventory.brand), coalesce(p_price, 0), inventory.stock,
         coalesce(nullif(trim(coalesce(p_image, '')), ''), inventory.image),
         nullif(trim(coalesce(p_description, '')), ''),
         case when inventory.stock = 0 and p_status = 'active' then 'out_of_stock' else p_status end
  from public.inventory_items inventory where inventory.id = resolved_inventory_id
  returning * into published_product;

  return published_product;
exception
  when unique_violation then
    raise exception 'This inventory product is already posted to the public store';
end;
$$;

revoke all on function public.publish_store_product_from_inventory(bigint, text, text, text, text, text, text, integer, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.publish_store_product_from_inventory(bigint, text, text, text, text, text, text, integer, numeric, numeric, text, text, text) to authenticated;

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

  select * into target_order from public.store_orders where id = p_order_id for update;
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
    if p_status <> 'completed' then raise exception 'A completed order cannot be moved to another status'; end if;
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

    -- Consistent product order prevents deadlocks when two orders complete together.
    perform product.id
    from public.store_products product
    join public.store_order_items item on item.product_id = product.id
    where item.order_id = p_order_id and product.shop_id = target_order.shop_id
    order by product.id for update of product;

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
        set stock = inventory.stock - line.quantity, updated_at = now()
        where inventory.id = line.inventory_item_id
          and inventory.shop_id = target_order.shop_id
          and inventory.stock >= line.quantity
        returning stock into remaining_stock;
        if not found then raise exception 'Insufficient inventory stock for product %', line.product_name; end if;

        update public.store_products product
        set stock = remaining_stock,
            status = case when remaining_stock = 0 then 'out_of_stock' else product.status end,
            updated_at = now()
        where product.id = line.product_id and product.shop_id = target_order.shop_id;
      else
        update public.store_products product
        set stock = product.stock - line.quantity,
            status = case when product.stock - line.quantity = 0 then 'out_of_stock' else product.status end,
            updated_at = now()
        where product.id = line.product_id and product.shop_id = target_order.shop_id
          and product.stock >= line.quantity;
        if not found then raise exception 'Insufficient stock for product %', line.product_name; end if;
      end if;
    end loop;

    update public.store_orders
    set order_status = 'completed', payment_status = 'completed',
        inventory_deducted_at = now(), updated_at = now()
    where id = p_order_id returning * into target_order;
  else
    update public.store_orders set order_status = p_status, updated_at = now()
    where id = p_order_id returning * into target_order;
  end if;

  return query select target_order.order_status, target_order.payment_status, target_order.inventory_deducted_at;
end;
$$;

revoke all on function public.set_store_order_status(uuid, text) from public, anon;
grant execute on function public.set_store_order_status(uuid, text) to authenticated;

commit;
