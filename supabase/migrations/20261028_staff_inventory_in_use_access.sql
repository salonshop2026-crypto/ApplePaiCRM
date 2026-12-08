-- Staff can view their branch inventory and manage materials moved into or out of use.
drop policy if exists staff_inventory_items_read on public.inventory_items;
create policy staff_inventory_items_read on public.inventory_items
  for select to authenticated
  using (public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id());

drop policy if exists staff_inventory_stock_update on public.inventory_items;
create policy staff_inventory_stock_update on public.inventory_items
  for update to authenticated
  using (public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id())
  with check (public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id());

drop policy if exists authenticated_inventory_in_use on public.inventory_in_use;
create policy authenticated_inventory_in_use on public.inventory_in_use
  for all to authenticated
  using (exists (
    select 1 from public.inventory_items i
    where i.id = inventory_in_use.item_id
      and (public.is_admin() or
        (public.get_auth_user_role() in ('MANAGER', 'STAFF')
          and i.shop_id = public.current_authorized_shop_id()))
  ))
  with check (exists (
    select 1 from public.inventory_items i
    where i.id = inventory_in_use.item_id
      and (public.is_admin() or
        (public.get_auth_user_role() in ('MANAGER', 'STAFF')
          and i.shop_id = public.current_authorized_shop_id()))
  ));
