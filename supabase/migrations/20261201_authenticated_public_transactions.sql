-- Require verified customer accounts for public appointments and store orders.
-- Public store fulfillment is pickup-only and customer contact comes from the
-- authenticated customer profile, never from editable checkout fields.
begin;

create or replace function public.create_public_store_order(
  p_customer_name text, p_customer_phone text, p_delivery_type text,
  p_address text, p_payment_method text, p_notes text, p_items jsonb
)
returns table(
  order_id uuid, order_number text, subtotal_amount numeric,
  tax_amount numeric, fee_amount numeric, total_amount numeric
)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  new_id uuid := gen_random_uuid();
  new_number text := 'GSO-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(new_id::text, 1, 6));
  linked_customer_id uuid;
  verified_customer_name text;
  verified_customer_phone text;
  requested_count integer;
  matched_count integer;
  calc_subtotal numeric(12,2) := 0;
  calc_taxes numeric(12,2) := 0;
  calc_fees numeric(12,2) := 0;
  calc_total numeric(12,2) := 0;
  tax_snapshot jsonb := '[]'::jsonb;
  fee_snapshot jsonb := '[]'::jsonb;
  cfg record;
  component numeric(12,2);
begin
  if auth.uid() is null then
    raise exception 'Sign in or create an account before placing an order';
  end if;
  if p_delivery_type <> 'pickup'
     or p_payment_method not in ('cash', 'card', 'upi')
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Invalid store pickup order';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  select customer.id, trim(customer.name), regexp_replace(customer.phone, '\D', '', 'g')
    into linked_customer_id, verified_customer_name, verified_customer_phone
  from public.customers customer
  where customer.auth_user_id = auth.uid() and customer.shop_id = target_shop_id
  limit 1;

  if linked_customer_id is null
     or length(coalesce(verified_customer_name, '')) < 2
     or verified_customer_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'A complete verified customer profile is required before ordering';
  end if;

  create temporary table if not exists pg_temp.requested_order_items(
    product_id uuid primary key, quantity integer not null
  ) on commit drop;
  truncate pg_temp.requested_order_items;
  insert into pg_temp.requested_order_items(product_id, quantity)
  select item.product_id, sum(item.quantity)::integer
  from jsonb_to_recordset(p_items) item(product_id uuid, quantity integer)
  where item.product_id is not null and item.quantity between 1 and 100
  group by item.product_id;

  select count(*) into requested_count from pg_temp.requested_order_items;
  if requested_count <> jsonb_array_length(p_items) then
    raise exception 'Order contains duplicate or invalid items';
  end if;

  select count(*), coalesce(sum(product.price * requested.quantity), 0)
    into matched_count, calc_subtotal
  from pg_temp.requested_order_items requested
  join public.store_products product on product.id = requested.product_id
  where product.shop_id = target_shop_id
    and product.status = 'active'
    and product.stock >= requested.quantity;

  if requested_count = 0 or matched_count <> requested_count or calc_subtotal <= 0 then
    raise exception 'One or more products are unavailable or have insufficient stock';
  end if;

  for cfg in
    select name, type, rate, applies_to
    from public.store_tax_fee_configs
    where (shop_id is null or shop_id = target_shop_id) and is_active
      and (applies_to = 'all' or applies_to = 'pickup')
    order by created_at
  loop
    if cfg.type = 'tax_percentage' then
      component := round(calc_subtotal * cfg.rate / 100.0, 2);
      calc_taxes := calc_taxes + component;
      tax_snapshot := tax_snapshot || jsonb_build_object('name', cfg.name, 'rate', cfg.rate, 'amount', component);
    else
      component := round(cfg.rate, 2);
      calc_fees := calc_fees + component;
      fee_snapshot := fee_snapshot || jsonb_build_object('name', cfg.name, 'amount', component);
    end if;
  end loop;
  calc_total := calc_subtotal + calc_taxes + calc_fees;

  insert into public.store_orders(
    id, shop_id, customer_id, order_number, customer_name, customer_phone,
    delivery_type, address, subtotal_amount, tax_amount, fee_amount,
    tax_details, fee_details, total_amount, payment_method, payment_status,
    order_status, notes, inventory_deducted_at
  ) values (
    new_id, target_shop_id, linked_customer_id, new_number, verified_customer_name,
    verified_customer_phone, 'pickup', null,
    calc_subtotal, calc_taxes, calc_fees, tax_snapshot, fee_snapshot, calc_total,
    p_payment_method, 'pending', 'pending', nullif(trim(coalesce(p_notes, '')), ''), null
  );

  insert into public.store_order_items(
    order_id, shop_id, product_id, product_name, product_image, price, quantity
  )
  select new_id, target_shop_id, product.id, product.name, product.image, product.price, requested.quantity
  from pg_temp.requested_order_items requested
  join public.store_products product on product.id = requested.product_id
  where product.shop_id = target_shop_id;

  return query select new_id, new_number, calc_subtotal, calc_taxes, calc_fees, calc_total;
end;
$$;

revoke all on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from public;
revoke execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from anon;
grant execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) to authenticated;

-- Booking data remains created by the atomic staff-slot RPC, but only a
-- verified Supabase customer session may invoke it.
revoke all on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) from public;
revoke execute on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) from anon;
grant execute on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) to authenticated;

notify pgrst, 'reload schema';
commit;
