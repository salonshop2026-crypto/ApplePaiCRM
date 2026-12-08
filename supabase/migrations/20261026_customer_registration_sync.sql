-- SALONIQ Customer Registration and Admin Visibility Sync Migration
-- Ensures every public customer registration immediately synchronizes to public.customers
-- and is visible in the Admin/Manager dashboard under the configured Public Catalog Shop.

begin;

-- 1. Create or replace the auth.users sync function and trigger
create or replace function public.handle_customer_auth_sync()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target_shop_id bigint;
  meta_account_type text;
  cust_name text;
  cust_phone text;
  normalized_phone text;
  cust_gender text;
  cust_dob date;
  user_email text;
  existing_id text;
begin
  -- Determine account type from metadata
  meta_account_type := lower(coalesce(new.raw_user_meta_data->>'account_type', ''));

  -- Only public customer signups belong in public.customers. Internal identities
  -- are provisioned through profiles/staff_members and must never be inferred.
  if meta_account_type <> 'customer' then
    return new;
  end if;

  -- Prevent internal staff/admin profiles from being synced as customers
  if exists (select 1 from public.profiles p where p.id = new.id) then
    return new;
  end if;

  user_email := lower(nullif(trim(new.email), ''));
  if user_email is null then
    return new;
  end if;

  -- Fail closed when the Main Branch is not configured. Never attach a public
  -- customer to a guessed branch.
  target_shop_id := public.resolve_public_catalog_shop_id();

  cust_name := trim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(user_email, '@', 1)));
  if length(cust_name) < 2 then
    cust_name := 'Customer';
  end if;

  cust_phone := coalesce(new.raw_user_meta_data->>'phone', '');
  normalized_phone := regexp_replace(cust_phone, '\D', '', 'g');
  if normalized_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Customer signup requires a valid 10-digit Indian mobile number';
  end if;
  cust_phone := '+91' || normalized_phone;

  cust_gender := lower(coalesce(new.raw_user_meta_data->>'gender', 'female'));
  if cust_gender not in ('male', 'female', 'other') then
    cust_gender := 'female';
  end if;

  begin
    cust_dob := (new.raw_user_meta_data->>'dob')::date;
    if cust_dob >= current_date then
      cust_dob := null;
    end if;
  exception when others then
    cust_dob := null;
  end;

  -- Auth ownership is the only automatic identity link. Historical rows with
  -- matching contact data remain unlinked for manual reconciliation.
  select id into existing_id
  from public.customers
  where auth_user_id = new.id
  limit 1
  for update;

  if existing_id is not null then
    update public.customers
    set auth_user_id = new.id,
        name = coalesce(nullif(name, ''), cust_name),
        email = user_email,
        phone = case when phone is null or phone = '' or phone = '+919999999999' then cust_phone else phone end,
        gender = coalesce(gender, cust_gender),
        dob = coalesce(dob, cust_dob),
        updated_at = now()
    where id = existing_id;
  else
    begin
      insert into public.customers (
        shop_id, auth_user_id, name, email, phone, gender, dob,
        visit_count, total_spent, pending_amount, preferred_services
      ) values (
        target_shop_id, new.id, cust_name, user_email, cust_phone, cust_gender, cust_dob,
        0, 0, 0, '{}'
      );
    exception when unique_violation then
      -- A concurrent retry may already have created the exact auth-owned row.
      -- Any other conflict (including a historical phone collision) must fail
      -- closed instead of claiming the conflicting customer.
      if not exists (
        select 1 from public.customers c where c.auth_user_id = new.id
      ) then
        raise exception 'Customer profile conflicts with an existing record and requires manual reconciliation';
      end if;
    end;
  end if;

  return new;
end;
$$;

-- Trigger functions are not public RPC endpoints. Keep execution with the
-- function owner only; the trigger itself continues to invoke the function.
revoke all on function public.handle_customer_auth_sync() from public;
revoke all on function public.handle_customer_auth_sync() from anon, authenticated;

-- Drop trigger if exists and recreate
drop trigger if exists trg_customer_auth_sync on auth.users;
create trigger trg_customer_auth_sync
  after insert or update of email, raw_user_meta_data on auth.users
  for each row
  execute function public.handle_customer_auth_sync();

-- 2. Explicit security-definer RPC for frontend registration sync
create or replace function public.sync_customer_signup_profile(
  p_auth_user_id uuid,
  p_name text,
  p_email text,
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
  normalized_email text;
  normalized_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  target_shop_id bigint;
  result_row public.customers;
  clean_name text := trim(coalesce(p_name, ''));
  clean_gender text := lower(coalesce(p_gender, 'female'));
begin
  if p_auth_user_id is null then
    raise exception 'Auth user ID is required';
  end if;

  if auth.uid() is null or auth.uid() <> p_auth_user_id then
    raise exception 'Customers may only synchronize their own authenticated profile';
  end if;

  -- Ensure auth user exists
  if not exists (select 1 from auth.users where id = p_auth_user_id) then
    raise exception 'Target auth user does not exist';
  end if;

  -- Prevent team staff accounts from being synced as customers
  if exists (select 1 from public.profiles where id = p_auth_user_id) then
    raise exception 'Internal team accounts cannot create customer profiles';
  end if;

  -- Email is read from the authenticated identity, never trusted from RPC input.
  select lower(nullif(trim(email), '')) into normalized_email
  from auth.users where id = auth.uid();
  if normalized_email is null then
    raise exception 'A verified email is required';
  end if;

  if length(clean_name) < 2 then
    clean_name := coalesce(split_part(normalized_email, '@', 1), 'Customer');
  end if;

  if normalized_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Customer signup requires a valid 10-digit Indian mobile number';
  end if;

  if clean_gender not in ('male', 'female', 'other') then
    clean_gender := 'female';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  select c.* into result_row
  from public.customers c
  where c.auth_user_id = auth.uid()
  limit 1
  for update;

  if result_row.id is null then
    begin
      insert into public.customers (
        shop_id, auth_user_id, name, email, phone, gender, dob,
        visit_count, total_spent, pending_amount, preferred_services
      ) values (
        target_shop_id, auth.uid(), clean_name, normalized_email,
        '+91' || normalized_phone, clean_gender, p_dob, 0, 0, 0, '{}'
      ) returning * into result_row;
    exception when unique_violation then
      select c.* into result_row
      from public.customers c
      where c.auth_user_id = auth.uid();
      if result_row.id is null then
        raise exception 'Customer profile conflicts with an existing record and requires manual reconciliation';
      end if;
    end;
  else
    update public.customers
    set auth_user_id = p_auth_user_id,
        name = clean_name,
        email = normalized_email,
        phone = '+91' || normalized_phone,
        gender = clean_gender,
        dob = coalesce(p_dob, dob),
        updated_at = now()
    where id = result_row.id
      and auth_user_id = auth.uid()
    returning * into result_row;
  end if;

  return result_row;
end;
$$;

revoke all on function public.sync_customer_signup_profile(uuid, text, text, text, text, date) from public;
revoke all on function public.sync_customer_signup_profile(uuid, text, text, text, text, date) from anon;
grant execute on function public.sync_customer_signup_profile(uuid, text, text, text, text, date) to authenticated;

-- 3. Harden upsert_current_customer_profile to fallback to auth.users.email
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
  current_email text := lower(nullif(trim(coalesce(auth.jwt() ->> 'email', (select email from auth.users where id = current_user_id))), ''));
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
    raise exception 'A valid email is required';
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
  limit 1
  for update;

  if result_row.id is null then
    begin
      insert into public.customers (
        shop_id, auth_user_id, name, email, phone, gender, dob,
        visit_count, total_spent, pending_amount, preferred_services
      ) values (
        target_shop_id, current_user_id, trim(p_name), current_email,
        '+91' || normalized_phone, p_gender, p_dob, 0, 0, 0, '{}'
      ) returning * into result_row;
    exception when unique_violation then
      select c.* into result_row
      from public.customers c
      where c.auth_user_id = current_user_id;
      if result_row.id is null then
        raise exception 'Customer profile conflicts with an existing record and requires manual reconciliation';
      end if;
    end;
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
      and auth_user_id = current_user_id
    returning * into result_row;
  end if;

  if result_row.id is null then
    raise exception 'Customer profile could not be linked safely';
  end if;

  return result_row;
end;
$$;

revoke all on function public.upsert_current_customer_profile(text, text, text, date) from public;
revoke all on function public.upsert_current_customer_profile(text, text, text, date) from anon;
grant execute on function public.upsert_current_customer_profile(text, text, text, date) to authenticated;

-- 4. Idempotent Backfill: Sync any existing registered customer accounts in auth.users into public.customers
do $$
declare
  u record;
  target_shop bigint;
  c_name text;
  c_phone text;
  c_norm_phone text;
  c_gender text;
  c_dob date;
  existing_id text;
begin
  target_shop := public.resolve_public_catalog_shop_id();

  for u in (
    select id, email, raw_user_meta_data
    from auth.users
    where email is not null
      and lower(coalesce(raw_user_meta_data->>'account_type', '')) = 'customer'
      and not exists (select 1 from public.profiles p where p.id = auth.users.id)
  ) loop
    c_name := trim(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)));
    if length(c_name) < 2 then
      c_name := 'Customer';
    end if;

    c_phone := coalesce(u.raw_user_meta_data->>'phone', '');
    c_norm_phone := regexp_replace(c_phone, '\D', '', 'g');
    if c_norm_phone !~ '^[6-9][0-9]{9}$' then
      continue;
    end if;
    c_phone := '+91' || c_norm_phone;

    c_gender := lower(coalesce(u.raw_user_meta_data->>'gender', 'female'));
    if c_gender not in ('male', 'female', 'other') then
      c_gender := 'female';
    end if;

    begin
      c_dob := (u.raw_user_meta_data->>'dob')::date;
    exception when others then
      c_dob := null;
    end;

    select id into existing_id
    from public.customers
    where auth_user_id = u.id
    limit 1;

    if existing_id is not null then
      update public.customers
      set auth_user_id = u.id,
          name = coalesce(nullif(name, ''), c_name),
          email = lower(u.email),
          updated_at = now()
      where id = existing_id;
    else
      begin
        insert into public.customers (
          shop_id, auth_user_id, name, email, phone, gender, dob,
          visit_count, total_spent, pending_amount, preferred_services
        ) values (
          target_shop, u.id, c_name, lower(u.email), c_phone, c_gender, c_dob,
          0, 0, 0, '{}'
        );
      exception when unique_violation then
        -- Preserve ambiguous historical contact matches unchanged. A concurrent
        -- exact-auth insert is already idempotent; all other conflicts are left
        -- for explicit manual reconciliation.
        null;
      end;
    end if;
  end loop;
end $$;

-- 5. Enable Realtime on public.customers publication if not already included
do $$
begin
  alter publication supabase_realtime add table public.customers;
exception when others then
  -- Ignore duplicate_object or insufficient_privilege if publication already contains customers
  null;
end $$;

commit;
