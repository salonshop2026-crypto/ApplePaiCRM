-- SALONIQ customer authentication/profile binding.
-- REVIEW BEFORE APPLYING. This migration has not been executed by Codex.
-- Prerequisite: public.resolve_public_catalog_shop_id() from
-- 20261023_public_catalog_shop_and_service_pricing.sql.

begin;

alter table public.customers
  add column if not exists auth_user_id uuid references auth.users(id) on delete set null,
  add column if not exists dob date;

create unique index if not exists customers_auth_user_id_unique
  on public.customers (auth_user_id)
  where auth_user_id is not null;

create index if not exists customers_normalized_email_idx
  on public.customers (lower(email))
  where email is not null;

-- Anonymous guest booking retains the existing tightly validated insert path.
-- Authenticated customers must use the security-definer profile RPC so they
-- cannot choose a shop or attach themselves to an arbitrary CRM record.
drop policy if exists public_create_customers on public.customers;
create policy public_create_customers
  on public.customers
  for insert
  to anon
  with check (
    shop_id is not null
    and exists (select 1 from public.shops s where s.id = customers.shop_id and s.is_available = true)
    and name is not null and length(trim(name)) >= 2
    and phone is not null and length(trim(phone)) >= 8
    and (gender is null or gender in ('male', 'female', 'other'))
    and visit_count = 0
    and total_spent = 0
    and pending_amount = 0
    and auth_user_id is null
  );

drop policy if exists customers_read_own_profile on public.customers;
create policy customers_read_own_profile
  on public.customers
  for select
  to authenticated
  using (auth_user_id = auth.uid());

drop policy if exists customers_update_own_profile on public.customers;
-- No direct customer UPDATE policy is created. Financial and CRM-managed
-- columns share this row, so profile changes must go through narrowly scoped
-- security-definer functions instead of permitting arbitrary row updates.

create or replace function public.get_current_customer_profile()
returns setof public.customers
language sql
stable
security invoker
set search_path = public
as $$
  select c.*
  from public.customers c
  where c.auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function public.upsert_current_customer_profile(
  p_name text,
  p_phone text,
  p_gender text,
  p_dob date default null
)
returns public.customers
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  current_user_id uuid := auth.uid();
  current_email text := lower(nullif(trim(auth.jwt() ->> 'email'), ''));
  normalized_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  target_shop_id bigint;
  result_row public.customers;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if exists (select 1 from public.profiles p where p.id = current_user_id) then
    raise exception 'Internal team accounts cannot create customer profiles';
  end if;

  if current_email is null then
    raise exception 'A verified email is required';
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'A valid full name is required';
  end if;

  if normalized_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'A valid Indian mobile number is required';
  end if;

  if p_gender not in ('male', 'female', 'other') then
    raise exception 'Invalid gender';
  end if;

  if p_dob is not null and p_dob >= current_date then
    raise exception 'Date of birth must be in the past';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  select c.* into result_row
  from public.customers c
  where c.auth_user_id = current_user_id
     or (
       c.shop_id = target_shop_id
       and c.auth_user_id is null
       and (
         lower(c.email) = current_email
         or regexp_replace(c.phone, '\D', '', 'g') = normalized_phone
       )
     )
  order by (c.auth_user_id = current_user_id) desc, c.created_at asc
  limit 1
  for update;

  if result_row.id is null then
    insert into public.customers (
      shop_id, auth_user_id, name, email, phone, gender, dob,
      visit_count, total_spent, pending_amount, preferred_services
    ) values (
      target_shop_id, current_user_id, trim(p_name), current_email,
      '+91' || normalized_phone, p_gender, p_dob, 0, 0, 0, '{}'
    ) returning * into result_row;
  else
    update public.customers
    set auth_user_id = current_user_id,
        name = trim(p_name),
        email = current_email,
        phone = '+91' || normalized_phone,
        gender = p_gender,
        dob = p_dob,
        updated_at = now()
    where id = result_row.id
      and shop_id = target_shop_id
      and (auth_user_id is null or auth_user_id = current_user_id)
    returning * into result_row;
  end if;

  if result_row.id is null then
    raise exception 'Customer profile could not be linked safely';
  end if;

  return result_row;
end;
$$;

revoke all on function public.get_current_customer_profile() from public;
revoke all on function public.upsert_current_customer_profile(text, text, text, date) from public;
grant execute on function public.get_current_customer_profile() to authenticated;
grant execute on function public.upsert_current_customer_profile(text, text, text, date) to authenticated;

commit;
