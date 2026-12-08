begin;

-- Keep every open-stock record branch-scoped. This also repairs older RPC
-- versions that inserted an item_id without explicitly copying its shop_id.
alter table public.inventory_in_use
  add column if not exists shop_id bigint references public.shops(id) on delete cascade;

update public.inventory_in_use usage
set shop_id = item.shop_id
from public.inventory_items item
where item.id = usage.item_id
  and usage.shop_id is distinct from item.shop_id;

create or replace function public.assign_inventory_in_use_shop()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  item_shop_id bigint;
begin
  select shop_id
  into item_shop_id
  from public.inventory_items
  where id = new.item_id;

  if item_shop_id is null then
    raise exception 'Inventory item does not exist';
  end if;

  if new.shop_id is not null and new.shop_id <> item_shop_id then
    raise exception 'Opened inventory must belong to the same branch as its item';
  end if;

  new.shop_id := item_shop_id;
  return new;
end;
$$;

drop trigger if exists inventory_in_use_assign_shop on public.inventory_in_use;
create trigger inventory_in_use_assign_shop
before insert or update of item_id, shop_id on public.inventory_in_use
for each row execute function public.assign_inventory_in_use_shop();

alter table public.inventory_in_use
  alter column shop_id set not null;

create index if not exists inventory_in_use_shop_open_idx
  on public.inventory_in_use(shop_id, opened_date desc)
  where closed_at is null;

notify pgrst, 'reload schema';
commit;
