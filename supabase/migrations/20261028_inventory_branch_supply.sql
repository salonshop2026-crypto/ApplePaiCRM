create table if not exists public.inventory_transfers (
  id uuid primary key default gen_random_uuid(),
  source_shop_id bigint not null references public.shops(id) on delete restrict,
  target_shop_id bigint not null references public.shops(id) on delete restrict,
  item_id uuid not null,
  item_name text not null,
  quantity numeric not null check (quantity > 0),
  unit text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  check (source_shop_id <> target_shop_id)
);

alter table public.inventory_transfers enable row level security;
drop policy if exists inventory_transfers_admin_read on public.inventory_transfers;
create policy inventory_transfers_admin_read on public.inventory_transfers
  for select to authenticated using (public.is_admin());

create or replace function public.send_inventory_supply(
  p_source_shop_id bigint,
  p_target_shop_id bigint,
  p_lines jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  line jsonb;
  source_item public.inventory_items%rowtype;
  target_item public.inventory_items%rowtype;
  requested_qty numeric;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can send inventory between branches';
  end if;
  if p_source_shop_id = p_target_shop_id then
    raise exception 'Choose a different receiving branch';
  end if;
  if not exists (select 1 from public.shops where id = p_source_shop_id) then
    raise exception 'The sending branch does not exist';
  end if;
  if not exists (select 1 from public.shops where id = p_target_shop_id and is_available = true) then
    raise exception 'The receiving branch is unavailable';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Add at least one supply quantity';
  end if;
  if jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one supply quantity'; end if;

  for line in select value from jsonb_array_elements(p_lines)
  loop
    requested_qty := (line->>'quantity')::numeric;
    if requested_qty <= 0 then raise exception 'Supply quantities must be greater than zero'; end if;
    select * into source_item from public.inventory_items
      where id = (line->>'item_id')::uuid and shop_id = p_source_shop_id for update;
    if not found then raise exception 'A selected item is not in the sending branch inventory'; end if;
    if source_item.stock < requested_qty then raise exception 'Insufficient stock for %', source_item.name; end if;

    update public.inventory_items set stock = stock - requested_qty, updated_at = now()
      where id = source_item.id;
    select * into target_item from public.inventory_items
      where shop_id = p_target_shop_id
        and lower(trim(name)) = lower(trim(source_item.name))
        and lower(trim(coalesce(brand, ''))) = lower(trim(coalesce(source_item.brand, '')))
      order by created_at nulls last limit 1 for update;
    if found then
      update public.inventory_items set stock = stock + requested_qty, updated_at = now()
        where id = target_item.id;
    else
      insert into public.inventory_items (
        shop_id, name, category, brand, sku, unit, stock, in_use_stock, min_threshold,
        price, cost, image, description, supplier, updated_at
      ) values (
        p_target_shop_id, source_item.name, source_item.category, source_item.brand,
        source_item.sku, source_item.unit, requested_qty, 0, source_item.min_threshold,
        source_item.price, source_item.cost, source_item.image, source_item.description,
        source_item.supplier, now()
      );
    end if;
    insert into public.inventory_transfers(source_shop_id, target_shop_id, item_id, item_name, quantity, unit)
      values (p_source_shop_id, p_target_shop_id, source_item.id, source_item.name, requested_qty, source_item.unit);
  end loop;
  return jsonb_build_object('success', true, 'target_shop_id', p_target_shop_id);
end;
$$;

revoke all on function public.send_inventory_supply(bigint, bigint, jsonb) from public;
grant execute on function public.send_inventory_supply(bigint, bigint, jsonb) to authenticated;
