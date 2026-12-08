begin;

-- Opened stock is branch-scoped by inventory_in_use.shop_id. Allow staff to
-- read their own branch's records without depending on a joined item policy.
grant select on public.inventory_items, public.inventory_in_use to authenticated;

drop policy if exists staff_inventory_items_read on public.inventory_items;
create policy staff_inventory_items_read on public.inventory_items
  for select to authenticated
  using (
    public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
  );

drop policy if exists staff_inventory_in_use_read on public.inventory_in_use;
create policy staff_inventory_in_use_read on public.inventory_in_use
  for select to authenticated
  using (
    public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
  );

notify pgrst, 'reload schema';
commit;
