-- G-Spirit Salon live integration drift repair.
-- PREPARED ONLY: review and apply manually after explicit production approval.
-- Additive/idempotent; does not seed, delete, or reassign business data.
-- Requires the 20261023, 20261024, 20261026 and 20261027 migrations.

begin;

do $$
begin
  if to_regclass('public.shops') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.staff_members') is null
     or to_regclass('public.customers') is null
     or to_regclass('public.appointments') is null
     or to_regclass('public.services') is null
     or to_regclass('public.store_products') is null
     or to_regclass('public.store_orders') is null
     or to_regclass('public.store_order_items') is null then
    raise exception 'Required core schema is missing; stop before applying drift repair';
  end if;
  if to_regprocedure('public.resolve_public_catalog_shop_id()') is null then
    raise exception 'Public catalog resolver is missing; apply the 20261023 prerequisite first';
  end if;
end $$;

-- Re-establish the authoritative authorization helpers because the live project
-- contains only part of the earlier multi-shop migration. Replacing these
-- functions does not modify any profile, staff, shop, or business record.
create or replace function public.get_auth_user_role()
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.is_active = true
  limit 1;
$$;

create or replace function public.get_auth_user_shop_id()
returns bigint language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.shop_id from public.profiles p
  where p.id = auth.uid() and p.is_active = true
  limit 1;
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active = true
      and p.role in ('ADMIN')
  );
$$;

create or replace function public.current_authorized_shop_id()
returns bigint language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.shop_id from public.profiles p
  where p.id = auth.uid() and p.is_active = true
    and p.role in ('MANAGER', 'STAFF')
  limit 1;
$$;

create or replace function public.current_staff_member_id()
returns uuid language sql stable security definer
set search_path = public, pg_temp
as $$
  select sm.id
  from public.staff_members sm
  join public.profiles p on p.id = sm.profile_user_id
  where p.id = auth.uid() and p.is_active = true and p.role = 'STAFF'
    and p.shop_id = sm.shop_id
  limit 1;
$$;

revoke all on function public.get_auth_user_role() from public;
revoke all on function public.get_auth_user_shop_id() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.current_authorized_shop_id() from public;
revoke all on function public.current_staff_member_id() from public;
grant execute on function public.get_auth_user_role() to anon, authenticated;
grant execute on function public.get_auth_user_shop_id() to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.current_authorized_shop_id() to authenticated;
grant execute on function public.current_staff_member_id() to authenticated;

-- Public catalogue tables remain protected by their existing RLS policies.
grant select on public.shops, public.staff_members to anon;
grant select on public.shops, public.staff_members to authenticated;

-- Homepage content. No default rows are inserted by this migration.
create table if not exists public.homepage_director_content (
  singleton boolean primary key default true check (singleton),
  photo_url text not null default '',
  tag text not null default '',
  director_name text not null default '',
  designation text not null default '',
  experience_label text not null default '',
  bio text not null default '',
  whatsapp_url text default '',
  instagram_url text default '',
  facebook_url text default '',
  youtube_url text default '',
  stat_experience_value text default '',
  stat_experience_label text default '',
  stat_rating_value text default '',
  stat_rating_label text default '',
  stat_locations_value text default '',
  stat_locations_label text default '',
  stat_certified_value text default '',
  stat_certified_label text default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.homepage_promotional_banners (
  id uuid primary key default gen_random_uuid(),
  image_url text not null check (length(trim(image_url)) > 0),
  title text default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.homepage_salon_spaces (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  subtitle text default '',
  image_url text not null check (length(trim(image_url)) > 0),
  icon_name text not null default 'Scissors',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists homepage_promo_banners_order_idx
  on public.homepage_promotional_banners(is_active, display_order);
create index if not exists homepage_salon_spaces_order_idx
  on public.homepage_salon_spaces(is_active, display_order);

alter table public.homepage_director_content enable row level security;
alter table public.homepage_promotional_banners enable row level security;
alter table public.homepage_salon_spaces enable row level security;

grant select on public.homepage_director_content,
  public.homepage_promotional_banners, public.homepage_salon_spaces to anon, authenticated;
grant insert, update, delete on public.homepage_director_content,
  public.homepage_promotional_banners, public.homepage_salon_spaces to authenticated;

drop policy if exists homepage_director_public_read on public.homepage_director_content;
create policy homepage_director_public_read on public.homepage_director_content
  for select to anon, authenticated using (true);
drop policy if exists homepage_director_admin_all on public.homepage_director_content;
create policy homepage_director_admin_all on public.homepage_director_content
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists homepage_promo_banners_public_read on public.homepage_promotional_banners;
create policy homepage_promo_banners_public_read on public.homepage_promotional_banners
  for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists homepage_promo_banners_admin_all on public.homepage_promotional_banners;
create policy homepage_promo_banners_admin_all on public.homepage_promotional_banners
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists homepage_salon_spaces_public_read on public.homepage_salon_spaces;
create policy homepage_salon_spaces_public_read on public.homepage_salon_spaces
  for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists homepage_salon_spaces_admin_all on public.homepage_salon_spaces;
create policy homepage_salon_spaces_admin_all on public.homepage_salon_spaces
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Attendance uses the canonical staff UUID and authoritative profile linkage.
create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff_members(id) on delete cascade,
  staff_name text not null,
  shop_id bigint not null references public.shops(id) on delete cascade,
  shop_name text not null,
  date date not null,
  punch_in_time text,
  status text not null check (status in ('PRESENT', 'ABSENT', 'PENDING')),
  is_approved boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, date)
);

create index if not exists staff_attendance_shop_date_idx on public.staff_attendance(shop_id, date);
alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from anon, public;
grant select, insert, update, delete on public.staff_attendance to authenticated;

drop policy if exists staff_attendance_admin_manager_manage on public.staff_attendance;
create policy staff_attendance_admin_manager_manage on public.staff_attendance
  for all to authenticated
  using (public.is_admin() or
    (public.get_auth_user_role() = 'MANAGER' and shop_id = public.current_authorized_shop_id()))
  with check (public.is_admin() or
    (public.get_auth_user_role() = 'MANAGER' and shop_id = public.current_authorized_shop_id()));

drop policy if exists staff_attendance_staff_read on public.staff_attendance;
create policy staff_attendance_staff_read on public.staff_attendance
  for select to authenticated
  using (public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
    and staff_id = public.current_staff_member_id());

drop policy if exists staff_attendance_staff_insert on public.staff_attendance;
create policy staff_attendance_staff_insert on public.staff_attendance
  for insert to authenticated
  with check (public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
    and staff_id = public.current_staff_member_id()
    and is_approved = false and approved_by is null and approved_at is null);

-- Shop-scoped operational expenses used by the Admin and Manager expense tabs.
-- One row represents one monthly salary, bill, material purchase, or custom item.
-- No browser-local/demo expense values are copied by this migration.
create table if not exists public.operational_expenses (
  id uuid primary key default gen_random_uuid(),
  shop_id bigint not null references public.shops(id) on delete cascade,
  expense_month date not null check (expense_month = date_trunc('month', expense_month)::date),
  expense_date date not null,
  expense_type text not null check (expense_type in ('salary', 'electricity', 'rent', 'material', 'misc')),
  reference_id text not null default '',
  title text not null check (length(trim(title)) > 0),
  category text not null default 'General',
  amount numeric(12,2) not null check (amount >= 0),
  quantity numeric(12,2) check (quantity is null or quantity >= 0),
  payment_status text not null default 'pending' check (payment_status in ('paid', 'pending')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists operational_expenses_monthly_reference_uidx
  on public.operational_expenses(shop_id, expense_month, expense_type, reference_id)
  where reference_id <> '';
create index if not exists operational_expenses_shop_month_idx
  on public.operational_expenses(shop_id, expense_month, expense_type);

alter table public.operational_expenses enable row level security;
revoke all on public.operational_expenses from anon, public;
grant select, insert, update, delete on public.operational_expenses to authenticated;

drop policy if exists operational_expenses_admin_manager_manage on public.operational_expenses;
create policy operational_expenses_admin_manager_manage on public.operational_expenses
  for all to authenticated
  using (
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER'
      and shop_id = public.current_authorized_shop_id())
  )
  with check (
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER'
      and shop_id = public.current_authorized_shop_id())
  );

-- Store configuration is shop-specific. This migration deliberately creates no fee/tax rows.
create table if not exists public.store_tax_fee_configs (
  id uuid primary key default gen_random_uuid(),
  shop_id bigint not null references public.shops(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  type text not null check (type in ('tax_percentage', 'fixed_fee')),
  rate numeric(10,2) not null check (rate >= 0),
  applies_to text not null default 'all' check (applies_to in ('all', 'delivery', 'pickup')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists store_tax_fee_configs_shop_idx on public.store_tax_fee_configs(shop_id, is_active);
alter table public.store_tax_fee_configs enable row level security;
revoke all on public.store_tax_fee_configs from anon, public;
grant select, insert, update, delete on public.store_tax_fee_configs to authenticated;

drop policy if exists store_tax_fee_configs_admin_manager_manage on public.store_tax_fee_configs;
create policy store_tax_fee_configs_admin_manager_manage on public.store_tax_fee_configs
  for all to authenticated
  using (public.is_admin() or
    (public.get_auth_user_role() = 'MANAGER' and shop_id = public.current_authorized_shop_id()))
  with check (public.is_admin() or
    (public.get_auth_user_role() = 'MANAGER' and shop_id = public.current_authorized_shop_id()));

alter table public.store_orders
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists subtotal_amount numeric(12,2),
  add column if not exists tax_amount numeric(12,2) not null default 0,
  add column if not exists fee_amount numeric(12,2) not null default 0,
  add column if not exists tax_details jsonb not null default '[]'::jsonb,
  add column if not exists fee_details jsonb not null default '[]'::jsonb;
create index if not exists store_orders_customer_idx on public.store_orders(customer_id, created_at desc);

create or replace function public.get_public_store_tax_fee_configs()
returns table(id uuid, name text, type text, rate numeric, applies_to text, is_active boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
  select c.id, c.name, c.type, c.rate, c.applies_to, c.is_active
  from public.store_tax_fee_configs c
  where c.shop_id = public.resolve_public_catalog_shop_id() and c.is_active
  order by c.created_at;
$$;
revoke all on function public.get_public_store_tax_fee_configs() from public;
grant execute on function public.get_public_store_tax_fee_configs() to anon, authenticated;

-- Public appointment creation: server-authoritative shop, services, totals and customer ownership.
create or replace function public.create_public_appointment(
  p_service_ids bigint[], p_customer_name text, p_customer_phone text,
  p_appointment_date date, p_appointment_time time, p_notes text default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  new_id uuid := gen_random_uuid();
  expected_count integer;
  matched_count integer;
  calculated_total numeric(12,2);
  selected_names text[];
  linked_customer_id uuid;
begin
  expected_count := coalesce(array_length(p_service_ids, 1), 0);
  if expected_count < 1 or expected_count > 20
     or expected_count <> (select count(distinct x) from unnest(p_service_ids) x)
     or length(trim(coalesce(p_customer_name, ''))) < 2
     or trim(coalesce(p_customer_phone, '')) !~ '^[6-9][0-9]{9}$'
     or p_appointment_date < current_date
     or (p_appointment_date = current_date and p_appointment_time <= localtime) then
    raise exception 'Invalid public appointment request';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();
  select count(*), coalesce(sum(total_price), 0), array_agg(service_name order by id)
    into matched_count, calculated_total, selected_names
  from public.services
  where shop_id = target_shop_id and is_active and id = any(p_service_ids);
  if matched_count <> expected_count then
    raise exception 'One or more selected services are unavailable';
  end if;

  if auth.uid() is not null then
    select c.id into linked_customer_id from public.customers c
    where c.auth_user_id = auth.uid() and c.shop_id = target_shop_id limit 1;
  end if;

  insert into public.appointments(
    id, shop_id, customer_id, customer_name, customer_phone, staff_member_id,
    service_ids, service_names, service_name, appointment_date, appointment_time,
    status, total, notes
  ) values (
    new_id, target_shop_id, linked_customer_id, trim(p_customer_name), trim(p_customer_phone), null,
    p_service_ids, selected_names, array_to_string(selected_names, ', '),
    p_appointment_date, p_appointment_time, 'scheduled', calculated_total,
    concat('Public Booking', case when nullif(trim(coalesce(p_notes, '')), '') is null then '' else ': ' || trim(p_notes) end)
  );
  return new_id;
end;
$$;
revoke all on function public.create_public_appointment(bigint[], text, text, date, time, text) from public;
grant execute on function public.create_public_appointment(bigint[], text, text, date, time, text) to anon, authenticated;

-- Authenticated customers can only read/cancel records linked to their profile.
drop policy if exists customer_own_appointments_read on public.appointments;
create policy customer_own_appointments_read on public.appointments for select to authenticated
  using (exists (select 1 from public.customers c
    where c.id = appointments.customer_id and c.auth_user_id = auth.uid()));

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
  requested_count integer;
  matched_count integer;
  calc_subtotal numeric(12,2) := 0;
  calc_taxes numeric(12,2) := 0;
  calc_fees numeric(12,2) := 0;
  calc_total numeric(12,2) := 0;
  tax_snapshot jsonb := '[]'::jsonb;
  fee_snapshot jsonb := '[]'::jsonb;
  cfg record;
  line record;
  component numeric(12,2);
begin
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or trim(coalesce(p_customer_phone, '')) !~ '^[6-9][0-9]{9}$'
     or p_delivery_type not in ('pickup', 'delivery')
     or p_payment_method not in ('cash', 'card', 'upi')
     or (p_delivery_type = 'delivery' and length(trim(coalesce(p_address, ''))) < 5)
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Invalid public store order';
  end if;
  target_shop_id := public.resolve_public_catalog_shop_id();

  create temporary table if not exists pg_temp.requested_order_items(
    product_id uuid primary key, quantity integer not null
  ) on commit drop;
  truncate pg_temp.requested_order_items;
  insert into pg_temp.requested_order_items(product_id, quantity)
  select x.product_id, sum(x.quantity)::integer
  from jsonb_to_recordset(p_items) x(product_id uuid, quantity integer)
  where x.product_id is not null and x.quantity between 1 and 100
  group by x.product_id;

  select count(*) into requested_count from pg_temp.requested_order_items;
  if requested_count <> jsonb_array_length(p_items) then
    raise exception 'Order contains duplicate or invalid items';
  end if;
  select count(*), coalesce(sum(p.price * r.quantity), 0)
    into matched_count, calc_subtotal
  from pg_temp.requested_order_items r
  join public.store_products p on p.id = r.product_id
  where p.shop_id = target_shop_id and p.status = 'active' and p.stock >= r.quantity;
  if requested_count = 0 or matched_count <> requested_count or calc_subtotal <= 0 then
    raise exception 'One or more products are unavailable or have insufficient stock';
  end if;

  for cfg in select name, type, rate, applies_to from public.store_tax_fee_configs
    where shop_id = target_shop_id and is_active
      and (applies_to = 'all' or applies_to = p_delivery_type)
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

  if auth.uid() is not null then
    select c.id into linked_customer_id from public.customers c
    where c.auth_user_id = auth.uid() and c.shop_id = target_shop_id limit 1;
  end if;

  insert into public.store_orders(
    id, shop_id, customer_id, order_number, customer_name, customer_phone,
    delivery_type, address, subtotal_amount, tax_amount, fee_amount,
    tax_details, fee_details, total_amount, payment_method, payment_status,
    order_status, notes
  ) values (
    new_id, target_shop_id, linked_customer_id, new_number, trim(p_customer_name), trim(p_customer_phone),
    p_delivery_type, case when p_delivery_type = 'delivery' then trim(p_address) end,
    calc_subtotal, calc_taxes, calc_fees, tax_snapshot, fee_snapshot, calc_total,
    p_payment_method, 'pending', 'pending', nullif(trim(coalesce(p_notes, '')), '')
  );

  insert into public.store_order_items(order_id, product_id, product_name, product_image, price, quantity)
  select new_id, p.id, p.name, p.image, p.price, r.quantity
  from pg_temp.requested_order_items r join public.store_products p on p.id = r.product_id
  where p.shop_id = target_shop_id;

  for line in select product_id, quantity from pg_temp.requested_order_items loop
    update public.store_products set stock = stock - line.quantity,
      status = case when stock - line.quantity = 0 then 'out_of_stock' else status end,
      updated_at = now()
    where id = line.product_id and shop_id = target_shop_id
      and status = 'active' and stock >= line.quantity;
    if not found then raise exception 'Inventory changed while the order was being placed'; end if;
  end loop;
  return query select new_id, new_number, calc_subtotal, calc_taxes, calc_fees, calc_total;
end;
$$;
revoke all on function public.create_public_store_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_public_store_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.get_current_customer_orders()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select coalesce(jsonb_agg(payload order by payload->>'created_at' desc), '[]'::jsonb) into result
  from (
    select jsonb_build_object(
      'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
      'customer_phone', o.customer_phone, 'delivery_type', o.delivery_type,
      'address', o.address, 'subtotal_amount', coalesce(o.subtotal_amount, o.total_amount),
      'tax_amount', o.tax_amount, 'fee_amount', o.fee_amount, 'tax_details', o.tax_details,
      'fee_details', o.fee_details, 'total_amount', o.total_amount,
      'payment_method', o.payment_method, 'payment_status', o.payment_status,
      'order_status', o.order_status, 'notes', o.notes, 'created_at', o.created_at,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'product_name', i.product_name,
        'product_image', i.product_image, 'price', i.price, 'quantity', i.quantity
      )) from public.store_order_items i where i.order_id = o.id), '[]'::jsonb)
    ) payload
    from public.store_orders o
    join public.customers c on c.id = o.customer_id
    where c.auth_user_id = auth.uid()
  ) q;
  return result;
end;
$$;
revoke all on function public.get_current_customer_orders() from public, anon;
grant execute on function public.get_current_customer_orders() to authenticated;

-- Remove phone-only history/cancellation access if an earlier draft was applied.
do $$ begin
  if to_regprocedure('public.get_public_customer_orders(text)') is not null then
    execute 'revoke all on function public.get_public_customer_orders(text) from public, anon, authenticated';
  end if;
  if to_regprocedure('public.cancel_public_store_order(uuid,text)') is not null then
    execute 'revoke all on function public.cancel_public_store_order(uuid,text) from public, anon, authenticated';
  end if;
  if to_regprocedure('public.cancel_public_appointment(uuid,text)') is not null then
    execute 'revoke all on function public.cancel_public_appointment(uuid,text) from public, anon, authenticated';
  end if;
end $$;

create or replace function public.cancel_current_customer_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
declare item record;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.store_orders o join public.customers c on c.id = o.customer_id
    where o.id = p_order_id and c.auth_user_id = auth.uid() and o.order_status = 'pending'
  ) then raise exception 'Order is not cancellable by this customer'; end if;
  update public.store_orders set order_status = 'cancelled', updated_at = now() where id = p_order_id;
  for item in select product_id, quantity from public.store_order_items
    where order_id = p_order_id and product_id is not null
  loop
    update public.store_products set stock = stock + item.quantity,
      status = case when status = 'out_of_stock' then 'active' else status end,
      updated_at = now() where id = item.product_id;
  end loop;
  return true;
end;
$$;
revoke all on function public.cancel_current_customer_order(uuid) from public, anon;
grant execute on function public.cancel_current_customer_order(uuid) to authenticated;

create or replace function public.cancel_current_customer_appointment(p_appointment_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.appointments a set status = 'cancelled', updated_at = now()
  where a.id = p_appointment_id and a.status = 'scheduled'
    and exists (select 1 from public.customers c
      where c.id = a.customer_id and c.auth_user_id = auth.uid());
  if not found then raise exception 'Appointment is not cancellable by this customer'; end if;
  return true;
end;
$$;
revoke all on function public.cancel_current_customer_appointment(uuid) from public, anon;
grant execute on function public.cancel_current_customer_appointment(uuid) to authenticated;

commit;
