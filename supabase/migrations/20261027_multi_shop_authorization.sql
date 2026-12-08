-- SALONIQ authoritative multi-shop scope hardening.
-- REVIEW/APPLY MANUALLY after 20261023, 20261024 and 20261026.
-- This migration changes policies/functions only; it does not reassign or delete data.

begin;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and p.role in ('ADMIN')
  );
$$;

create or replace function public.current_authorized_shop_id()
returns bigint
language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.shop_id
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active = true
    and p.role in ('MANAGER', 'STAFF')
  limit 1;
$$;

create or replace function public.can_access_shop(target_shop_id bigint)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.is_admin()
      or target_shop_id = public.current_authorized_shop_id();
$$;

create or replace function public.current_staff_member_id()
returns uuid
language sql stable security definer
set search_path = public, pg_temp
as $$
  select sm.id
  from public.staff_members sm
  join public.profiles p on p.id = sm.profile_user_id
  where p.id = auth.uid()
    and p.is_active = true
    and p.role = 'STAFF'
    and p.shop_id = sm.shop_id
  limit 1;
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.current_authorized_shop_id() from public;
revoke all on function public.can_access_shop(bigint) from public;
revoke all on function public.current_staff_member_id() from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.current_authorized_shop_id() to authenticated;
grant execute on function public.can_access_shop(bigint) to authenticated;
grant execute on function public.current_staff_member_id() to authenticated;

-- Main Branch supports one or more active Admin identities. The permanent
-- app_settings relationship is separate from every Admin's dashboard selection.
create or replace function public.resolve_public_catalog_shop_id()
returns bigint
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  resolved_shop_id bigint;
begin
  select s.public_catalog_shop_id into resolved_shop_id
  from public.app_settings s
  where s.singleton = true;

  if resolved_shop_id is null then
    raise exception 'Public catalog shop is not configured';
  end if;
  if not exists (
    select 1
    from public.shops sh
    where sh.id = resolved_shop_id and sh.is_available = true
  ) then
    raise exception 'Public catalog shop is not available';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.shop_id = resolved_shop_id
      and p.role in ('ADMIN')
      and p.is_active = true
  ) then
    raise exception 'Public catalog shop has no active Admin';
  end if;
  return resolved_shop_id;
end;
$$;

revoke all on function public.resolve_public_catalog_shop_id() from public;
grant execute on function public.resolve_public_catalog_shop_id() to anon, authenticated;

-- Profile rows are authoritative. Users may read their own row but may not
-- edit role/shop/activity fields. Admin provisioning remains an Admin action.
drop policy if exists authenticated_manage_profiles on public.profiles;
drop policy if exists profiles_admin_manage_policy on public.profiles;
drop policy if exists profiles_insert_policy on public.profiles;
drop policy if exists profiles_manager_update_policy on public.profiles;
drop policy if exists profiles_select_policy on public.profiles;
drop policy if exists profiles_self_update_policy on public.profiles;
drop policy if exists profiles_read_scope on public.profiles;
drop policy if exists profiles_admin_manage on public.profiles;
create policy profiles_read_scope on public.profiles for select to authenticated
  using (public.is_admin() or id = auth.uid());
create policy profiles_admin_manage on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists authenticated_manage_shops on public.shops;
drop policy if exists public_read_shops on public.shops;
drop policy if exists shops_admin_manage_policy on public.shops;
drop policy if exists shops_manager_update_policy on public.shops;
drop policy if exists shops_authenticated_read on public.shops;
drop policy if exists shops_admin_manage on public.shops;
create policy shops_authenticated_read on public.shops for select to authenticated
  using (public.is_admin() or id = public.current_authorized_shop_id());
create policy shops_admin_manage on public.shops for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy public_read_main_shop on public.shops for select to anon
  using (id = public.resolve_public_catalog_shop_id() and is_available = true);

-- Remove the known legacy policies explicitly. PostgreSQL policies are
-- permissive by default, so leaving any broader policy would bypass the new
-- shop boundary through OR-combination.
drop policy if exists authenticated_read_services on public.services;
drop policy if exists services_admin_manager_manage on public.services;
drop policy if exists staff_members_admin_manager_modify on public.staff_members;
drop policy if exists staff_members_admin_manager_select on public.staff_members;
drop policy if exists staff_members_coworker_select on public.staff_members;
drop policy if exists customers_role_and_shop_isolation on public.customers;
drop policy if exists appointments_role_and_staff_isolation on public.appointments;
drop policy if exists orders_admin_manage on public.store_orders;
drop policy if exists store_products_admin_manage on public.store_products;
drop policy if exists staff_expenses_admin_access on public.staff_expenses;
drop policy if exists admin_manage_styles on public.styles_showcase;

-- Admin has global operational access. Manager may manage only the shop in
-- their active authoritative profile. Staff receives read policies separately.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'services','staff_members','customers','appointments','inventory_items',
    'store_products','store_orders','tally_items','expenses','purchases',
    'staff_expenses','staff_attendance','styles_showcase'
  ] loop
    if to_regclass('public.' || table_name) is not null then
      execute format('alter table public.%I enable row level security', table_name);
      execute format('drop policy if exists shop_isolated_authenticated_manage on public.%I', table_name);
      execute format('drop policy if exists admin_manager_shop_manage on public.%I', table_name);
      execute format(
        'create policy admin_manager_shop_manage on public.%I for all to authenticated
         using (public.is_admin() or
           (public.get_auth_user_role() = ''MANAGER'' and shop_id = public.current_authorized_shop_id()))
         with check (public.is_admin() or
           (public.get_auth_user_role() = ''MANAGER'' and shop_id = public.current_authorized_shop_id()))', table_name
      );
    end if;
  end loop;
end $$;

-- Staff can read only the same-shop records required by booking and their
-- operational dashboard. No general Staff write policy is created.
do $$
declare table_name text;
begin
  foreach table_name in array array['services','staff_members','customers','appointments'] loop
    execute format('drop policy if exists staff_assigned_shop_read on public.%I', table_name);
    execute format(
      'create policy staff_assigned_shop_read on public.%I for select to authenticated
       using (public.get_auth_user_role() = ''STAFF'' and
              shop_id = public.current_authorized_shop_id())', table_name
    );
  end loop;
end $$;

drop policy if exists staff_own_appointments_write on public.appointments;
create policy staff_own_appointments_write on public.appointments for all to authenticated
  using (
    public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
    and staff_member_id = public.current_staff_member_id()
  )
  with check (
    public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
    and staff_member_id = public.current_staff_member_id()
  );

do $$ begin
  if to_regclass('public.staff_expenses') is not null then
    execute 'drop policy if exists staff_own_expenses on public.staff_expenses';
    execute $policy$
      create policy staff_own_expenses on public.staff_expenses for all to authenticated
      using (
        public.get_auth_user_role() = 'STAFF'
        and shop_id = public.current_authorized_shop_id()
        and staff_id = public.current_staff_member_id()::text
      )
      with check (
        public.get_auth_user_role() = 'STAFF'
        and shop_id = public.current_authorized_shop_id()
        and staff_id = public.current_staff_member_id()::text
      )
    $policy$;
  end if;
  if to_regclass('public.staff_attendance') is not null then
    execute 'drop policy if exists staff_own_attendance on public.staff_attendance';
    execute $policy$
      create policy staff_own_attendance on public.staff_attendance for all to authenticated
      using (
        public.get_auth_user_role() = 'STAFF'
        and shop_id = public.current_authorized_shop_id()
        and staff_id = public.current_staff_member_id()::text
      )
      with check (
        public.get_auth_user_role() = 'STAFF'
        and shop_id = public.current_authorized_shop_id()
        and staff_id = public.current_staff_member_id()::text
        and is_approved = false
        and approved_by is null
        and approved_at is null
      )
    $policy$;
  end if;
end $$;

-- Public catalogue reads are limited to the permanent Main Branch.
drop policy if exists public_read_services on public.services;
create policy public_read_services on public.services for select to anon
  using (shop_id = public.resolve_public_catalog_shop_id() and is_active = true);

drop policy if exists public_read_available_staff on public.staff_members;
create policy public_read_available_staff on public.staff_members for select to anon
  using (shop_id = public.resolve_public_catalog_shop_id() and available = true);

drop policy if exists public_read_store_products on public.store_products;
create policy public_read_store_products on public.store_products for select to anon
  using (shop_id = public.resolve_public_catalog_shop_id() and status in ('active', 'out_of_stock'));

do $$ begin
  if to_regclass('public.styles_showcase') is not null then
    execute 'drop policy if exists public_read_published_styles on public.styles_showcase';
    execute $policy$
      create policy public_read_published_styles on public.styles_showcase for select to anon
      using (shop_id = public.resolve_public_catalog_shop_id() and is_published = true)
    $policy$;
  end if;
end $$;

-- Child records inherit authorization from their parent instead of using true.
drop policy if exists authenticated_inventory_in_use on public.inventory_in_use;
create policy authenticated_inventory_in_use on public.inventory_in_use for all to authenticated
  using (exists (
    select 1 from public.inventory_items i
    where i.id = inventory_in_use.item_id
      and (public.is_admin() or
        (public.get_auth_user_role() = 'MANAGER' and i.shop_id = public.current_authorized_shop_id()))
  ))
  with check (exists (
    select 1 from public.inventory_items i
    where i.id = inventory_in_use.item_id
      and (public.is_admin() or
        (public.get_auth_user_role() = 'MANAGER' and i.shop_id = public.current_authorized_shop_id()))
  ));

drop policy if exists authenticated_store_order_items on public.store_order_items;
drop policy if exists public_create_order_items on public.store_order_items;
create policy authenticated_store_order_items on public.store_order_items for all to authenticated
  using (exists (
    select 1 from public.store_orders o
    where o.id = store_order_items.order_id
      and (public.is_admin() or
        (public.get_auth_user_role() = 'MANAGER' and o.shop_id = public.current_authorized_shop_id()))
  ))
  with check (exists (
    select 1 from public.store_orders o
    where o.id = store_order_items.order_id
      and (public.is_admin() or
        (public.get_auth_user_role() = 'MANAGER' and o.shop_id = public.current_authorized_shop_id()))
  ));

-- Anonymous callers never choose a customer/appointment/order shop directly.
-- Public appointments continue through create_public_appointment(). Public
-- customer profiles use the authenticated profile RPC/trigger.
drop policy if exists public_create_appointments on public.appointments;
drop policy if exists public_create_customers on public.customers;
drop policy if exists public_create_orders on public.store_orders;

commit;
