-- Step 3, phase 5: atomic write paths for the salon_v2 cutover.
-- Additive only. Legacy public tables and the live application remain unchanged.

begin;

alter table salon_v2.appointments
  add column if not exists booking_request_key uuid unique;
alter table salon_v2.store_orders
  add column if not exists order_request_key uuid unique;

create or replace function salon_v2.create_public_appointment(
  p_request_key uuid,
  p_branch_id uuid,
  p_customer_full_name text,
  p_customer_phone_number text,
  p_appointment_start_at timestamptz,
  p_service_variant_ids uuid[],
  p_primary_staff_member_id uuid default null,
  p_customer_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
declare
  existing_result jsonb;
  customer_record_id uuid;
  appointment_record salon_v2.appointments%rowtype;
  variant_record record;
  clean_name text := nullif(trim(p_customer_full_name), '');
  clean_phone text := regexp_replace(coalesce(p_customer_phone_number, ''), '[^0-9+]', '', 'g');
  total_duration_minutes integer := 0;
  subtotal numeric(12,2) := 0;
  requested_variant_count integer;
begin
  if p_request_key is null then raise exception 'A request key is required'; end if;

  select jsonb_build_object(
    'appointment', to_jsonb(appointment),
    'services', coalesce((select jsonb_agg(to_jsonb(item) order by item.display_order) from salon_v2.appointment_services item where item.appointment_id = appointment.id), '[]'::jsonb)
  ) into existing_result
  from salon_v2.appointments appointment
  where appointment.booking_request_key = p_request_key;
  if existing_result is not null then return existing_result; end if;

  if clean_name is null or length(clean_name) > 160 then raise exception 'A valid customer name is required'; end if;
  if length(clean_phone) < 8 or length(clean_phone) > 20 then raise exception 'A valid customer phone number is required'; end if;
  if p_appointment_start_at <= now() then raise exception 'Appointment start must be in the future'; end if;
  if coalesce(cardinality(p_service_variant_ids), 0) = 0 then raise exception 'At least one service is required'; end if;

  perform 1
  from salon_v2.business_settings settings
  where settings.singleton and settings.is_online_booking_enabled;
  if not found then raise exception 'Online booking is disabled'; end if;

  perform 1 from salon_v2.branches branch
  where branch.id = p_branch_id and branch.is_active and branch.is_publicly_visible;
  if not found then raise exception 'The selected branch is unavailable'; end if;

  if p_primary_staff_member_id is not null then
    perform 1
    from salon_v2.staff_members staff
    join salon_v2.staff_branch_assignments assignment on assignment.staff_member_id = staff.id
    where staff.id = p_primary_staff_member_id
      and staff.is_active and staff.is_available
      and assignment.branch_id = p_branch_id and assignment.is_active
      and assignment.effective_from_date <= (p_appointment_start_at at time zone 'Asia/Kolkata')::date
      and (assignment.effective_to_date is null or assignment.effective_to_date >= (p_appointment_start_at at time zone 'Asia/Kolkata')::date);
    if not found then raise exception 'The selected staff member is unavailable at this branch'; end if;
  end if;

  requested_variant_count := cardinality(p_service_variant_ids);
  for variant_record in
    select variant.id variant_id, variant.service_id, service.name service_name,
      variant.name variant_name, price.duration_minutes, price.price_amount
    from unnest(p_service_variant_ids) with ordinality requested(variant_id, display_order)
    join salon_v2.service_variants variant on variant.id = requested.variant_id and variant.is_active
    join salon_v2.services service on service.id = variant.service_id and service.is_active
    join salon_v2.branch_service_prices price on price.service_variant_id = variant.id
      and price.branch_id = p_branch_id and price.is_available
    order by requested.display_order
  loop
    total_duration_minutes := total_duration_minutes + variant_record.duration_minutes;
    subtotal := subtotal + variant_record.price_amount;
  end loop;
  if total_duration_minutes <= 0 or subtotal < 0 then raise exception 'One or more selected services are unavailable'; end if;
  if (select count(distinct variant_id) from unnest(p_service_variant_ids) variant_id) <> requested_variant_count then raise exception 'Duplicate service input is invalid'; end if;
  if (select count(*) from salon_v2.branch_service_prices price where price.branch_id = p_branch_id and price.is_available and price.service_variant_id = any(p_service_variant_ids)) <> requested_variant_count then
    raise exception 'One or more selected services are unavailable';
  end if;

  select customer.id into customer_record_id
  from salon_v2.customers customer where customer.phone_number = clean_phone limit 1;
  if customer_record_id is null then
    insert into salon_v2.customers (full_name, phone_number, is_active)
    values (clean_name, clean_phone, true)
    on conflict (phone_number) do nothing
    returning id into customer_record_id;
    if customer_record_id is null then
      select customer.id into customer_record_id from salon_v2.customers customer where customer.phone_number = clean_phone limit 1;
    end if;
  end if;

  insert into salon_v2.appointments (
    booking_request_key, appointment_number, branch_id, customer_id, primary_staff_member_id,
    customer_name_snapshot, customer_phone_snapshot, appointment_start_at, appointment_end_at,
    status_code, booking_source_code, subtotal_amount, total_amount, paid_amount,
    payment_status_code, customer_notes, created_by_user_profile_id
  ) values (
    p_request_key, 'APT-' || upper(substr(replace(p_request_key::text, '-', ''), 1, 16)),
    p_branch_id, customer_record_id, p_primary_staff_member_id, clean_name, clean_phone,
    p_appointment_start_at, p_appointment_start_at + make_interval(mins => total_duration_minutes),
    'pending', case when auth.uid() is null then 'customer_web' else 'customer_web' end,
    subtotal, subtotal, 0, 'unpaid', nullif(trim(p_customer_notes), ''), salon_v2.current_user_profile_id()
  ) returning * into appointment_record;

  insert into salon_v2.appointment_services (
    appointment_id, service_id, service_variant_id, assigned_staff_member_id,
    service_name_snapshot, service_variant_name_snapshot, duration_minutes_snapshot,
    unit_price_amount, quantity, line_total_amount, display_order
  )
  select appointment_record.id, variant.service_id, variant.id, p_primary_staff_member_id,
    service.name, variant.name, price.duration_minutes, price.price_amount, 1, price.price_amount,
    (requested.display_order - 1)::integer
  from unnest(p_service_variant_ids) with ordinality requested(variant_id, display_order)
  join salon_v2.service_variants variant on variant.id = requested.variant_id
  join salon_v2.services service on service.id = variant.service_id
  join salon_v2.branch_service_prices price on price.service_variant_id = variant.id
    and price.branch_id = p_branch_id;

  return jsonb_build_object(
    'appointment', to_jsonb(appointment_record),
    'services', (select jsonb_agg(to_jsonb(item) order by item.display_order) from salon_v2.appointment_services item where item.appointment_id = appointment_record.id)
  );
exception when unique_violation then
  select jsonb_build_object(
    'appointment', to_jsonb(appointment),
    'services', coalesce((select jsonb_agg(to_jsonb(item) order by item.display_order) from salon_v2.appointment_services item where item.appointment_id = appointment.id), '[]'::jsonb)
  ) into existing_result from salon_v2.appointments appointment where appointment.booking_request_key = p_request_key;
  if existing_result is not null then return existing_result; end if;
  raise;
end;
$$;

create or replace function salon_v2.create_public_store_order(
  p_request_key uuid,
  p_branch_id uuid,
  p_customer_full_name text,
  p_customer_phone_number text,
  p_delivery_type_code text,
  p_delivery_address_json jsonb,
  p_payment_method_code text,
  p_items jsonb,
  p_customer_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
declare
  existing_result jsonb;
  customer_record_id uuid;
  order_record salon_v2.store_orders%rowtype;
  item_record record;
  clean_name text := nullif(trim(p_customer_full_name), '');
  clean_phone text := regexp_replace(coalesce(p_customer_phone_number, ''), '[^0-9+]', '', 'g');
  subtotal numeric(12,2) := 0;
  requested_item_count integer;
  valid_item_count integer := 0;
begin
  if p_request_key is null then raise exception 'A request key is required'; end if;
  select jsonb_build_object('order', to_jsonb(store_order), 'items', coalesce((select jsonb_agg(to_jsonb(item)) from salon_v2.store_order_items item where item.store_order_id = store_order.id), '[]'::jsonb))
  into existing_result from salon_v2.store_orders store_order where store_order.order_request_key = p_request_key;
  if existing_result is not null then return existing_result; end if;

  if clean_name is null or length(clean_name) > 160 then raise exception 'A valid customer name is required'; end if;
  if length(clean_phone) < 8 or length(clean_phone) > 20 then raise exception 'A valid customer phone number is required'; end if;
  if p_delivery_type_code not in ('pickup','delivery') then raise exception 'Invalid delivery type'; end if;
  if p_delivery_type_code = 'delivery' and (p_delivery_address_json is null or jsonb_typeof(p_delivery_address_json) <> 'object') then raise exception 'Delivery address is required'; end if;
  if p_payment_method_code not in ('cash','cash_on_delivery','upi','card','bank_transfer','wallet','other') then raise exception 'Invalid payment method'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'At least one product is required'; end if;
  requested_item_count := jsonb_array_length(p_items);

  perform 1 from salon_v2.business_settings settings where settings.singleton and settings.is_online_store_enabled;
  if not found then raise exception 'Online store is disabled'; end if;
  perform 1 from salon_v2.branches branch where branch.id = p_branch_id and branch.is_active and branch.is_publicly_visible;
  if not found then raise exception 'The selected branch is unavailable'; end if;

  for item_record in
    select product.id product_id, product.inventory_item_id, product.name, product.primary_image_url,
      product.selling_price_amount, requested.quantity,
      coalesce(balance.available_quantity, 0) available_quantity
    from jsonb_to_recordset(p_items) as requested(product_id uuid, quantity integer)
    join salon_v2.store_products product on product.id = requested.product_id and product.status_code = 'active'
    left join salon_v2.branch_inventory_balances balance on balance.inventory_item_id = product.inventory_item_id and balance.branch_id = p_branch_id
  loop
    if item_record.quantity <= 0 or item_record.quantity > 100 then raise exception 'Invalid product quantity'; end if;
    if item_record.available_quantity < item_record.quantity then raise exception 'Insufficient stock for %', item_record.name; end if;
    subtotal := subtotal + item_record.selling_price_amount * item_record.quantity;
    valid_item_count := valid_item_count + 1;
  end loop;
  if valid_item_count <> requested_item_count then raise exception 'One or more products are unavailable'; end if;
  if (select count(distinct product_id) from jsonb_to_recordset(p_items) as requested(product_id uuid, quantity integer)) <> requested_item_count then raise exception 'Duplicate products are invalid'; end if;
  if subtotal <= 0 then raise exception 'One or more products are unavailable'; end if;

  select customer.id into customer_record_id from salon_v2.customers customer where customer.phone_number = clean_phone limit 1;
  if customer_record_id is null then
    insert into salon_v2.customers (full_name, phone_number, is_active) values (clean_name, clean_phone, true)
    on conflict (phone_number) do nothing
    returning id into customer_record_id;
    if customer_record_id is null then
      select customer.id into customer_record_id from salon_v2.customers customer where customer.phone_number = clean_phone limit 1;
    end if;
  end if;

  insert into salon_v2.store_orders (
    order_request_key, order_number, branch_id, customer_id, customer_name_snapshot,
    customer_phone_snapshot, delivery_type_code, delivery_address_json, order_status_code,
    payment_status_code, payment_method_code, subtotal_amount, total_amount, paid_amount,
    customer_notes
  ) values (
    p_request_key, 'ORD-' || upper(substr(replace(p_request_key::text, '-', ''), 1, 16)),
    p_branch_id, customer_record_id, clean_name, clean_phone, p_delivery_type_code,
    case when p_delivery_type_code = 'delivery' then p_delivery_address_json else null end,
    'pending', 'pending', p_payment_method_code, subtotal, subtotal, 0, nullif(trim(p_customer_notes), '')
  ) returning * into order_record;

  insert into salon_v2.store_order_items (
    store_order_id, store_product_id, product_name_snapshot, product_image_url_snapshot,
    unit_price_amount, quantity, line_total_amount
  )
  select order_record.id, product.id, product.name, product.primary_image_url,
    product.selling_price_amount, requested.quantity, product.selling_price_amount * requested.quantity
  from jsonb_to_recordset(p_items) as requested(product_id uuid, quantity integer)
  join salon_v2.store_products product on product.id = requested.product_id;

  return jsonb_build_object('order', to_jsonb(order_record), 'items', (select jsonb_agg(to_jsonb(item)) from salon_v2.store_order_items item where item.store_order_id = order_record.id));
exception when unique_violation then
  select jsonb_build_object('order', to_jsonb(store_order), 'items', coalesce((select jsonb_agg(to_jsonb(item)) from salon_v2.store_order_items item where item.store_order_id = store_order.id), '[]'::jsonb))
  into existing_result from salon_v2.store_orders store_order where store_order.order_request_key = p_request_key;
  if existing_result is not null then return existing_result; end if;
  raise;
end;
$$;

create or replace function salon_v2.apply_inventory_adjustment(
  p_request_key uuid,
  p_branch_id uuid,
  p_inventory_item_id uuid,
  p_quantity_delta numeric,
  p_expected_version integer,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
declare
  balance salon_v2.branch_inventory_balances%rowtype;
  movement salon_v2.inventory_movements%rowtype;
begin
  if p_request_key is null or p_quantity_delta = 0 then raise exception 'A request key and non-zero quantity are required'; end if;
  if not salon_v2.can_manage_branch(p_branch_id) then raise exception 'Not authorized for this branch'; end if;

  select * into movement from salon_v2.inventory_movements
  where request_key = p_request_key and branch_id = p_branch_id and inventory_item_id = p_inventory_item_id
  limit 1;
  if found then return jsonb_build_object('movement', to_jsonb(movement)); end if;

  select * into balance from salon_v2.branch_inventory_balances
  where branch_id = p_branch_id and inventory_item_id = p_inventory_item_id for update;
  if not found then
    if p_expected_version <> 0 or p_quantity_delta < 0 then raise exception 'Inventory balance does not exist'; end if;
    insert into salon_v2.branch_inventory_balances (branch_id, inventory_item_id, available_quantity, version_number)
    values (p_branch_id, p_inventory_item_id, p_quantity_delta, 1) returning * into balance;
  else
    if balance.version_number <> p_expected_version then raise exception 'Inventory was updated by another request'; end if;
    if balance.available_quantity + p_quantity_delta < 0 then raise exception 'Inventory cannot become negative'; end if;
    update salon_v2.branch_inventory_balances
    set available_quantity = available_quantity + p_quantity_delta,
      version_number = version_number + 1, updated_at = now()
    where id = balance.id returning * into balance;
  end if;

  insert into salon_v2.inventory_movements (
    branch_id, inventory_item_id, movement_type_code, quantity_delta, request_key,
    notes, recorded_by_user_profile_id
  ) values (
    p_branch_id, p_inventory_item_id,
    case when p_quantity_delta > 0 then 'adjustment_in' else 'adjustment_out' end,
    p_quantity_delta, p_request_key, nullif(trim(p_notes), ''), salon_v2.current_user_profile_id()
  ) returning * into movement;

  return jsonb_build_object('balance', to_jsonb(balance), 'movement', to_jsonb(movement));
end;
$$;

create or replace function salon_v2.record_staff_punch(
  p_request_key uuid,
  p_branch_id uuid,
  p_action text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, auth, salon_v2, pg_temp
as $$
declare
  staff_id uuid := salon_v2.current_staff_member_id();
  local_date date := (now() at time zone 'Asia/Kolkata')::date;
  attendance salon_v2.staff_attendance%rowtype;
begin
  if auth.uid() is null or staff_id is null then raise exception 'Authenticated staff access is required'; end if;
  if p_request_key is null or p_action not in ('punch_in','punch_out') then raise exception 'A request key and valid punch action are required'; end if;
  if not salon_v2.can_work_in_branch(p_branch_id) then raise exception 'Not assigned to this branch'; end if;

  select * into attendance from salon_v2.staff_attendance
  where branch_id = p_branch_id and staff_member_id = staff_id and attendance_date = local_date for update;

  if p_action = 'punch_in' then
    if found and attendance.punch_in_at is not null then return to_jsonb(attendance); end if;
    insert into salon_v2.staff_attendance (
      branch_id, staff_member_id, attendance_date, punch_in_at, status_code,
      approval_status_code, notes
    ) values (p_branch_id, staff_id, local_date, now(), 'present', 'pending', nullif(trim(p_notes), ''))
    on conflict (branch_id, staff_member_id, attendance_date) do update
      set punch_in_at = coalesce(salon_v2.staff_attendance.punch_in_at, excluded.punch_in_at),
        notes = coalesce(excluded.notes, salon_v2.staff_attendance.notes), updated_at = now()
    returning * into attendance;
  else
    if not found or attendance.punch_in_at is null then raise exception 'Punch in before punching out'; end if;
    if attendance.punch_out_at is null then
      update salon_v2.staff_attendance set punch_out_at = now(), updated_at = now()
      where id = attendance.id returning * into attendance;
    end if;
  end if;
  return to_jsonb(attendance);
end;
$$;

revoke all on function salon_v2.create_public_appointment(uuid,uuid,text,text,timestamptz,uuid[],uuid,text) from public;
revoke all on function salon_v2.create_public_store_order(uuid,uuid,text,text,text,jsonb,text,jsonb,text) from public;
revoke all on function salon_v2.apply_inventory_adjustment(uuid,uuid,uuid,numeric,integer,text) from public;
revoke all on function salon_v2.record_staff_punch(uuid,uuid,text,text) from public;
grant execute on function salon_v2.create_public_appointment(uuid,uuid,text,text,timestamptz,uuid[],uuid,text) to anon, authenticated, service_role;
grant execute on function salon_v2.create_public_store_order(uuid,uuid,text,text,text,jsonb,text,jsonb,text) to anon, authenticated, service_role;
grant execute on function salon_v2.apply_inventory_adjustment(uuid,uuid,uuid,numeric,integer,text) to authenticated, service_role;
grant execute on function salon_v2.record_staff_punch(uuid,uuid,text,text) to authenticated, service_role;

commit;
