begin;

alter table public.services
  add column if not exists price_max numeric(12,2),
  add column if not exists price_type text not null default 'fixed',
  add column if not exists price_notes text,
  add column if not exists variants jsonb;

do $$ begin
  if exists (
    select 1 from public.services
    group by shop_id, service_name having count(*) > 1
  ) then
    raise exception 'Duplicate service names exist within a shop; reconcile them before applying this migration';
  end if;
end $$;

create unique index if not exists services_shop_name_uidx
  on public.services (shop_id, service_name);

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_price_type_check'
  ) then
    alter table public.services add constraint services_price_type_check
      check (price_type in ('fixed', 'range', 'starting', 'tiered'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_price_max_check'
  ) then
    alter table public.services add constraint services_price_max_check
      check (price_max is null or price_max >= total_price);
  end if;
end $$;

create table if not exists public.app_settings (
  singleton boolean primary key default true check (singleton),
  public_catalog_shop_id bigint references public.shops(id) on delete restrict,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (singleton, public_catalog_shop_id)
values (true, null)
on conflict (singleton) do nothing;

-- Auto-configure only when the existing authorization data has exactly one
-- active Admin/Admin with one valid available shop. Otherwise remain NULL.
update public.app_settings settings
set public_catalog_shop_id = candidate.shop_id,
    updated_at = now()
from (
  select min(p.shop_id) as shop_id
  from public.profiles p
  join public.shops s on s.id = p.shop_id and s.is_available = true
  where p.role in ('ADMIN') and p.is_active = true
  having count(*) = 1 and count(distinct p.shop_id) = 1
) candidate
where settings.singleton = true
  and settings.public_catalog_shop_id is null;

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, public;
grant select, insert, update on public.app_settings to authenticated;

drop policy if exists app_settings_admin_manage on public.app_settings;
create policy app_settings_admin_manage on public.app_settings for all to authenticated
  using (public.get_auth_user_role() in ('ADMIN'))
  with check (public.get_auth_user_role() in ('ADMIN'));

create or replace function public.resolve_public_catalog_shop_id()
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  resolved_shop_id bigint;
  matching_admins integer;
begin
  select s.public_catalog_shop_id into resolved_shop_id
  from public.app_settings s where s.singleton = true;

  if resolved_shop_id is null then
    raise exception 'Public catalog shop is not configured';
  end if;

  select count(*) into matching_admins
  from public.profiles p
  join public.shops sh on sh.id = p.shop_id
  where p.shop_id = resolved_shop_id
    and p.role in ('ADMIN')
    and p.is_active = true
    and sh.is_available = true;

  if matching_admins < 1 then
    raise exception 'Public catalog shop must have at least one active Admin profile';
  end if;

  return resolved_shop_id;
end;
$$;

revoke all on function public.resolve_public_catalog_shop_id() from public;
grant execute on function public.resolve_public_catalog_shop_id() to anon, authenticated;

drop policy if exists public_read_services on public.services;
create policy public_read_services on public.services for select to anon
  using (is_active = true and shop_id = public.resolve_public_catalog_shop_id());

drop policy if exists authenticated_read_services on public.services;
create policy authenticated_read_services on public.services for select to authenticated
  using (
    is_active = true and (
      shop_id = public.resolve_public_catalog_shop_id()
      or
      public.get_auth_user_role() in ('ADMIN')
      or (public.get_auth_user_role() in ('MANAGER', 'STAFF') and shop_id = public.get_auth_user_shop_id())
    )
  );

drop policy if exists services_admin_manager_manage on public.services;
create policy services_admin_manager_manage on public.services for all to authenticated
  using (
    (public.get_auth_user_role() = 'ADMIN')
    or (public.get_auth_user_role() in ('ADMIN', 'MANAGER') and shop_id = public.get_auth_user_shop_id())
  )
  with check (
    (public.get_auth_user_role() = 'ADMIN')
    or (public.get_auth_user_role() in ('ADMIN', 'MANAGER') and shop_id = public.get_auth_user_shop_id())
  );

drop policy if exists public_create_appointments on public.appointments;
create policy public_create_appointments on public.appointments for insert to anon, authenticated
  with check (
    shop_id = public.resolve_public_catalog_shop_id()
    and appointment_date >= current_date
    and status = 'scheduled'
    and customer_name is not null and length(trim(customer_name)) >= 2
    and customer_id is null
    and staff_member_id is null
    and total >= 0
  );

create or replace function public.create_public_appointment(
  p_service_ids bigint[],
  p_customer_name text,
  p_customer_phone text,
  p_appointment_date date,
  p_appointment_time time,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  appointment_id uuid := gen_random_uuid();
  expected_count integer;
  matched_count integer;
  service_total numeric(12,2);
  service_names text[];
begin
  target_shop_id := public.resolve_public_catalog_shop_id();
  expected_count := coalesce(array_length(p_service_ids, 1), 0);

  if expected_count = 0 or p_customer_name is null or length(trim(p_customer_name)) < 2
     or p_customer_phone is null or length(trim(p_customer_phone)) < 8
     or p_appointment_date < current_date then
    raise exception 'Invalid public appointment request';
  end if;

  select count(*), sum(total_price), array_agg(service_name order by id)
    into matched_count, service_total, service_names
  from public.services
  where shop_id = target_shop_id and is_active = true and id = any(p_service_ids);

  if matched_count <> expected_count then
    raise exception 'One or more selected services are invalid for the public catalog shop';
  end if;

  insert into public.appointments (
    id, shop_id, customer_id, customer_name, customer_phone, staff_member_id,
    service_ids, service_names, service_name, appointment_date, appointment_time,
    status, total, notes
  ) values (
    appointment_id, target_shop_id, null, trim(p_customer_name), trim(p_customer_phone), null,
    p_service_ids, service_names, array_to_string(service_names, ', '),
    p_appointment_date, p_appointment_time, 'scheduled', service_total,
    concat('Public Booking', case when nullif(trim(p_notes), '') is null then '' else ': ' || trim(p_notes) end)
  );

  return appointment_id;
end;
$$;

revoke all on function public.create_public_appointment(bigint[], text, text, date, time, text) from public;
grant execute on function public.create_public_appointment(bigint[], text, text, date, time, text) to anon, authenticated;

commit;
