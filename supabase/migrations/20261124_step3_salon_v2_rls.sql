-- Step 3, phase 3: secure the additive salon_v2 schema.
-- This migration does not alter public-schema data and does not switch the application.
-- It is intentionally rerunnable so a partially applied dashboard run can be retried safely.

begin;

grant usage on schema salon_v2 to anon, authenticated;

create or replace function salon_v2.current_staff_member_id()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select staff.id
  from salon_v2.staff_members as staff
  join salon_v2.user_profiles as profile on profile.id = staff.user_profile_id
  where profile.auth_user_id = auth.uid()
    and profile.is_active
    and staff.is_active
  limit 1;
$$;

create or replace function salon_v2.current_customer_id()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select customer.id
  from salon_v2.customers as customer
  where customer.auth_user_id = auth.uid()
    and customer.is_active
  limit 1;
$$;

create or replace function salon_v2.can_manage_branch(target_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select coalesce(
    salon_v2.is_owner_or_admin()
    or (
      salon_v2.current_user_role() = 'manager'
      and exists (
        select 1
        from salon_v2.user_branch_assignments as assignment
        where assignment.user_profile_id = salon_v2.current_user_profile_id()
          and assignment.branch_id = target_branch_id
          and assignment.assignment_role_code = 'manager'
      )
    ),
    false
  );
$$;

create or replace function salon_v2.can_work_in_branch(target_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select coalesce(
    salon_v2.can_manage_branch(target_branch_id)
    or exists (
      select 1
      from salon_v2.staff_branch_assignments as assignment
      where assignment.staff_member_id = salon_v2.current_staff_member_id()
        and assignment.branch_id = target_branch_id
        and assignment.is_active
        and assignment.effective_from_date <= current_date
        and (assignment.effective_to_date is null or assignment.effective_to_date >= current_date)
    ),
    false
  );
$$;

-- Parent access is evaluated in security-definer helpers so child-table policies do not
-- recursively invoke each other (appointments <-> appointment_services).
create or replace function salon_v2.can_manage_appointment(target_appointment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select coalesce(
    exists (
      select 1 from salon_v2.appointments as appointment
      where appointment.id = target_appointment_id
        and salon_v2.can_manage_branch(appointment.branch_id)
    ),
    false
  );
$$;

create or replace function salon_v2.can_read_appointment(target_appointment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
  select coalesce(
    exists (
      select 1
      from salon_v2.appointments as appointment
      where appointment.id = target_appointment_id
        and (
          salon_v2.can_manage_branch(appointment.branch_id)
          or appointment.customer_id = salon_v2.current_customer_id()
          or appointment.primary_staff_member_id = salon_v2.current_staff_member_id()
          or exists (
            select 1 from salon_v2.appointment_services as item
            where item.appointment_id = appointment.id
              and item.assigned_staff_member_id = salon_v2.current_staff_member_id()
          )
        )
    ),
    false
  );
$$;

revoke all on function salon_v2.current_staff_member_id() from public;
revoke all on function salon_v2.current_customer_id() from public;
revoke all on function salon_v2.can_manage_branch(uuid) from public;
revoke all on function salon_v2.can_work_in_branch(uuid) from public;
revoke all on function salon_v2.can_manage_appointment(uuid) from public;
revoke all on function salon_v2.can_read_appointment(uuid) from public;
grant execute on function salon_v2.current_staff_member_id() to authenticated;
grant execute on function salon_v2.current_customer_id() to authenticated;
grant execute on function salon_v2.can_manage_branch(uuid) to authenticated;
grant execute on function salon_v2.can_work_in_branch(uuid) to authenticated;
grant execute on function salon_v2.can_manage_appointment(uuid) to authenticated;
grant execute on function salon_v2.can_read_appointment(uuid) to authenticated;

-- RLS is enabled on every application table before client privileges are granted.
do $block$
declare
  table_name text;
begin
  for table_name in
    select tablename
    from pg_catalog.pg_tables
    where schemaname = 'salon_v2'
  loop
    execute format('alter table salon_v2.%I enable row level security', table_name);
    execute format('alter table salon_v2.%I force row level security', table_name);
    execute format('drop policy if exists owner_admin_all on salon_v2.%I', table_name);
    execute format(
      'create policy owner_admin_all on salon_v2.%I for all to authenticated using (salon_v2.is_owner_or_admin()) with check (salon_v2.is_owner_or_admin())',
      table_name
    );
  end loop;
end
$block$;

-- Public, read-only catalogue. Internal settings, customer data and operational data are excluded.
grant select on
  salon_v2.business_profile,
  salon_v2.branches,
  salon_v2.services,
  salon_v2.service_variants,
  salon_v2.branch_service_prices,
  salon_v2.site_assets,
  salon_v2.hero_banners,
  salon_v2.promotional_banners,
  salon_v2.salon_spaces,
  salon_v2.director_profiles,
  salon_v2.style_showcase_items,
  salon_v2.store_products,
  salon_v2.store_product_images,
  salon_v2.tax_rules
to anon, authenticated;

-- These records are intentionally admin-only in this phase. Naming them here makes the
-- denial explicit even if a future default privilege is changed.
revoke all on salon_v2.private_documents from anon;

create policy public_business_profile_read on salon_v2.business_profile
  for select to anon, authenticated using (is_active);
create policy public_branch_read on salon_v2.branches
  for select to anon, authenticated using (is_active and is_publicly_visible);
create policy public_service_read on salon_v2.services
  for select to anon, authenticated using (is_active);
create policy public_service_variant_read on salon_v2.service_variants
  for select to anon, authenticated using (
    is_active and exists (
      select 1 from salon_v2.services as service
      where service.id = service_variants.service_id and service.is_active
    )
  );
create policy public_branch_service_price_read on salon_v2.branch_service_prices
  for select to anon, authenticated using (
    is_available and exists (
      select 1 from salon_v2.branches as branch
      where branch.id = branch_service_prices.branch_id
        and branch.is_active and branch.is_publicly_visible
    )
  );
create policy public_site_asset_read on salon_v2.site_assets
  for select to anon, authenticated using (is_active);
create policy public_hero_banner_read on salon_v2.hero_banners
  for select to anon, authenticated using (
    is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  );
create policy public_promotional_banner_read on salon_v2.promotional_banners
  for select to anon, authenticated using (
    is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  );
create policy public_salon_space_read on salon_v2.salon_spaces
  for select to anon, authenticated using (is_active);
create policy public_director_profile_read on salon_v2.director_profiles
  for select to anon, authenticated using (is_active);
create policy public_style_showcase_read on salon_v2.style_showcase_items
  for select to anon, authenticated using (is_published);
create policy public_store_product_read on salon_v2.store_products
  for select to anon, authenticated using (status_code = 'active');
create policy public_store_product_image_read on salon_v2.store_product_images
  for select to anon, authenticated using (
    exists (
      select 1 from salon_v2.store_products as product
      where product.id = store_product_images.store_product_id and product.status_code = 'active'
    )
  );
create policy public_tax_rule_read on salon_v2.tax_rules
  for select to anon, authenticated using (is_active);

-- Authenticated clients receive table privileges, while the policies below remain the authority.
grant select, insert, update, delete on all tables in schema salon_v2 to authenticated;
grant usage, select on all sequences in schema salon_v2 to authenticated;

-- Identity rows are never self-writable: profile changes use reviewed RPCs in the cutover phase.
create policy user_profile_self_read on salon_v2.user_profiles
  for select to authenticated using (auth_user_id = auth.uid());
create policy user_branch_assignment_self_read on salon_v2.user_branch_assignments
  for select to authenticated using (user_profile_id = salon_v2.current_user_profile_id());
create policy customer_self_read on salon_v2.customers
  for select to authenticated using (auth_user_id = auth.uid());
create policy staff_self_read on salon_v2.staff_members
  for select to authenticated using (id = salon_v2.current_staff_member_id());
create policy staff_assignment_self_read on salon_v2.staff_branch_assignments
  for select to authenticated using (staff_member_id = salon_v2.current_staff_member_id());

-- Managers can operate only within their assigned branches.
create policy manager_branch_manage on salon_v2.branches
  for all to authenticated
  using (salon_v2.can_manage_branch(id))
  with check (salon_v2.can_manage_branch(id));

do $block$
declare
  table_name text;
begin
  foreach table_name in array array[
    'branch_service_prices','expenses','staff_credit_transactions','staff_settlements',
    'staff_attendance','hero_banners','promotional_banners','salon_spaces',
    'style_showcase_items','notifications','inventory_movements','inventory_allocations',
    'purchase_orders','appointments','appointment_materials','store_orders','tax_rules'
  ]
  loop
    execute format('drop policy if exists manager_branch_manage on salon_v2.%I', table_name);
    execute format(
      'create policy manager_branch_manage on salon_v2.%I for all to authenticated using (salon_v2.can_manage_branch(branch_id)) with check (salon_v2.can_manage_branch(branch_id))',
      table_name
    );
  end loop;
end
$block$;

create policy manager_branch_inventory_balance_manage on salon_v2.branch_inventory_balances
  for all to authenticated
  using (salon_v2.can_manage_branch(branch_id))
  with check (salon_v2.can_manage_branch(branch_id));
create policy manager_staff_branch_assignment_read on salon_v2.staff_branch_assignments
  for select to authenticated using (salon_v2.can_manage_branch(branch_id));
create policy manager_user_branch_assignment_read on salon_v2.user_branch_assignments
  for select to authenticated using (salon_v2.can_manage_branch(branch_id));
create policy manager_staff_read on salon_v2.staff_members
  for select to authenticated using (
    exists (
      select 1 from salon_v2.staff_branch_assignments as assignment
      where assignment.staff_member_id = staff_members.id
        and salon_v2.can_manage_branch(assignment.branch_id)
    )
  );
create policy management_customer_manage on salon_v2.customers
  for all to authenticated
  using (salon_v2.is_management())
  with check (salon_v2.is_management());

-- Managers can access dependent records only through a parent in an assigned branch.
create policy manager_expense_receipt_manage on salon_v2.expense_receipts
  for all to authenticated using (
    exists (select 1 from salon_v2.expenses as parent where parent.id = expense_receipts.expense_id and salon_v2.can_manage_branch(parent.branch_id))
  ) with check (
    exists (select 1 from salon_v2.expenses as parent where parent.id = expense_receipts.expense_id and salon_v2.can_manage_branch(parent.branch_id))
  );
create policy manager_appointment_service_manage on salon_v2.appointment_services
  for all to authenticated
  using (salon_v2.can_manage_appointment(appointment_id))
  with check (salon_v2.can_manage_appointment(appointment_id));
create policy manager_appointment_payment_manage on salon_v2.appointment_payments
  for all to authenticated
  using (salon_v2.can_manage_appointment(appointment_id))
  with check (salon_v2.can_manage_appointment(appointment_id));
create policy manager_purchase_item_manage on salon_v2.purchase_order_items
  for all to authenticated using (
    exists (select 1 from salon_v2.purchase_orders as parent where parent.id = purchase_order_items.purchase_order_id and salon_v2.can_manage_branch(parent.branch_id))
  ) with check (
    exists (select 1 from salon_v2.purchase_orders as parent where parent.id = purchase_order_items.purchase_order_id and salon_v2.can_manage_branch(parent.branch_id))
  );
create policy manager_purchase_payment_manage on salon_v2.purchase_payments
  for all to authenticated using (
    exists (select 1 from salon_v2.purchase_orders as parent where parent.id = purchase_payments.purchase_order_id and salon_v2.can_manage_branch(parent.branch_id))
  ) with check (
    exists (select 1 from salon_v2.purchase_orders as parent where parent.id = purchase_payments.purchase_order_id and salon_v2.can_manage_branch(parent.branch_id))
  );
create policy manager_store_order_item_manage on salon_v2.store_order_items
  for all to authenticated using (
    exists (select 1 from salon_v2.store_orders as parent where parent.id = store_order_items.store_order_id and salon_v2.can_manage_branch(parent.branch_id))
  ) with check (
    exists (select 1 from salon_v2.store_orders as parent where parent.id = store_order_items.store_order_id and salon_v2.can_manage_branch(parent.branch_id))
  );
create policy manager_store_order_payment_manage on salon_v2.store_order_payments
  for all to authenticated using (
    exists (select 1 from salon_v2.store_orders as parent where parent.id = store_order_payments.store_order_id and salon_v2.can_manage_branch(parent.branch_id))
  ) with check (
    exists (select 1 from salon_v2.store_orders as parent where parent.id = store_order_payments.store_order_id and salon_v2.can_manage_branch(parent.branch_id))
  );
create policy manager_inventory_transfer_manage on salon_v2.inventory_transfers
  for all to authenticated
  using (salon_v2.can_manage_branch(source_branch_id) or salon_v2.can_manage_branch(destination_branch_id))
  with check (salon_v2.can_manage_branch(source_branch_id) and salon_v2.can_manage_branch(destination_branch_id));
create policy manager_inventory_transfer_item_manage on salon_v2.inventory_transfer_items
  for all to authenticated using (
    exists (
      select 1 from salon_v2.inventory_transfers as parent
      where parent.id = inventory_transfer_items.inventory_transfer_id
        and (salon_v2.can_manage_branch(parent.source_branch_id) or salon_v2.can_manage_branch(parent.destination_branch_id))
    )
  ) with check (
    exists (
      select 1 from salon_v2.inventory_transfers as parent
      where parent.id = inventory_transfer_items.inventory_transfer_id
        and salon_v2.can_manage_branch(parent.source_branch_id)
        and salon_v2.can_manage_branch(parent.destination_branch_id)
    )
  );

-- Staff read access is branch-scoped. Operational writes will use restricted RPCs later.
create policy staff_branch_read on salon_v2.branches
  for select to authenticated using (salon_v2.can_work_in_branch(id));
create policy staff_attendance_self_read on salon_v2.staff_attendance
  for select to authenticated using (staff_member_id = salon_v2.current_staff_member_id());
create policy staff_expense_self_read on salon_v2.expenses
  for select to authenticated using (staff_member_id = salon_v2.current_staff_member_id());
create policy staff_settlement_self_read on salon_v2.staff_settlements
  for select to authenticated using (staff_member_id = salon_v2.current_staff_member_id());
create policy staff_credit_self_read on salon_v2.staff_credit_transactions
  for select to authenticated using (staff_member_id = salon_v2.current_staff_member_id());
create policy staff_appointment_read on salon_v2.appointments
  for select to authenticated using (salon_v2.can_read_appointment(id));
create policy staff_appointment_service_read on salon_v2.appointment_services
  for select to authenticated using (salon_v2.can_read_appointment(appointment_id));
create policy staff_branch_inventory_read on salon_v2.branch_inventory_balances
  for select to authenticated using (salon_v2.can_work_in_branch(branch_id));
create policy staff_inventory_movement_read on salon_v2.inventory_movements
  for select to authenticated using (salon_v2.can_work_in_branch(branch_id));
create policy staff_inventory_allocation_read on salon_v2.inventory_allocations
  for select to authenticated using (
    salon_v2.can_work_in_branch(branch_id)
    and (
      assigned_to_type_code <> 'staff_member'
      or assigned_to_record_id = salon_v2.current_staff_member_id()
    )
  );

-- Customers can read their own bookings, orders and saved styles only.
create policy customer_appointment_read on salon_v2.appointments
  for select to authenticated using (customer_id = salon_v2.current_customer_id());
create policy customer_appointment_service_read on salon_v2.appointment_services
  for select to authenticated using (salon_v2.can_read_appointment(appointment_id));
create policy customer_appointment_payment_read on salon_v2.appointment_payments
  for select to authenticated using (salon_v2.can_read_appointment(appointment_id));
create policy customer_store_order_read on salon_v2.store_orders
  for select to authenticated using (customer_id = salon_v2.current_customer_id());
create policy customer_store_order_item_read on salon_v2.store_order_items
  for select to authenticated using (
    exists (
      select 1 from salon_v2.store_orders as parent
      where parent.id = store_order_items.store_order_id
        and parent.customer_id = salon_v2.current_customer_id()
    )
  );
create policy customer_store_order_payment_read on salon_v2.store_order_payments
  for select to authenticated using (
    exists (
      select 1 from salon_v2.store_orders as parent
      where parent.id = store_order_payments.store_order_id
        and parent.customer_id = salon_v2.current_customer_id()
    )
  );
create policy customer_saved_style_manage on salon_v2.customer_saved_styles
  for all to authenticated
  using (customer_id = salon_v2.current_customer_id())
  with check (customer_id = salon_v2.current_customer_id());

-- Notifications and device state are scoped to the signed-in profile.
create policy notification_recipient_read on salon_v2.notifications
  for select to authenticated using (
    status_code = 'published'
    and (expires_at is null or expires_at > now())
    and (branch_id is null or salon_v2.can_access_branch(branch_id))
    and exists (
      select 1 from salon_v2.notification_audiences as audience
      where audience.notification_id = notifications.id
        and audience.audience_role_code in ('public', 'all_authenticated', salon_v2.current_user_role())
    )
  );
create policy notification_audience_recipient_read on salon_v2.notification_audiences
  for select to authenticated using (
    audience_role_code in ('public', 'all_authenticated', salon_v2.current_user_role())
  );
create policy notification_event_self_manage on salon_v2.notification_events
  for all to authenticated
  using (user_profile_id = salon_v2.current_user_profile_id())
  with check (user_profile_id = salon_v2.current_user_profile_id());
create policy push_subscription_self_manage on salon_v2.push_subscriptions
  for all to authenticated
  using (user_profile_id = salon_v2.current_user_profile_id())
  with check (user_profile_id = salon_v2.current_user_profile_id());
create policy idempotency_request_self_read on salon_v2.idempotency_requests
  for select to authenticated using (actor_user_profile_id = salon_v2.current_user_profile_id());
create policy management_audit_log_read on salon_v2.audit_logs
  for select to authenticated using (
    salon_v2.is_owner_or_admin()
    or (branch_id is not null and salon_v2.can_manage_branch(branch_id))
  );

-- Explicitly preserve service-role access used by trusted server endpoints and migrations.
grant usage on schema salon_v2 to service_role;
grant all privileges on all tables in schema salon_v2 to service_role;
grant all privileges on all sequences in schema salon_v2 to service_role;
grant execute on all functions in schema salon_v2 to service_role;

commit;
