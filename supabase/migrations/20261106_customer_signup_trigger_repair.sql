-- Keep public customer signup from failing when a CRM customer already exists
-- with the same phone number. Customer records are linked only after Supabase
-- confirms the email address, and trigger failures never roll back auth.users.

begin;

create or replace function public.handle_customer_auth_sync()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  target_shop_id bigint;
  cust_name text;
  normalized_phone text;
  cust_gender text;
  cust_dob date;
  user_email text;
  target_customer_id uuid;
begin
  if lower(coalesce(new.raw_user_meta_data->>'account_type', '')) <> 'customer' then
    return new;
  end if;

  -- Never create or claim a CRM record before ownership of the email has been
  -- proved. The trigger runs again when email_confirmed_at is populated.
  if new.email_confirmed_at is null then
    return new;
  end if;

  if exists (select 1 from public.profiles p where p.id = new.id) then
    return new;
  end if;

  user_email := lower(nullif(trim(new.email), ''));
  normalized_phone := regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '\D', '', 'g');
  if user_email is null or normalized_phone !~ '^[6-9][0-9]{9}$' then
    return new;
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();
  cust_name := trim(coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(user_email, '@', 1)
  ));
  if length(cust_name) < 2 then cust_name := 'Customer'; end if;

  cust_gender := lower(coalesce(new.raw_user_meta_data->>'gender', 'female'));
  if cust_gender not in ('male', 'female', 'other') then cust_gender := 'female'; end if;

  begin
    cust_dob := nullif(new.raw_user_meta_data->>'dob', '')::date;
    if cust_dob >= current_date then cust_dob := null; end if;
  exception when others then
    cust_dob := null;
  end;

  -- Prefer the row already owned by this identity. Otherwise reconcile an
  -- unclaimed CRM row by verified email, or by phone only when that historical
  -- row has no email identity attached to it.
  select c.id into target_customer_id
  from public.customers c
  where c.auth_user_id = new.id
     or (
       c.shop_id = target_shop_id
       and c.auth_user_id is null
       and (
         lower(nullif(trim(c.email), '')) = user_email
         or (
           nullif(trim(c.email), '') is null
           and right(regexp_replace(c.phone, '\D', '', 'g'), 10) = normalized_phone
         )
       )
     )
  order by
    (c.auth_user_id = new.id) desc,
    (lower(nullif(trim(c.email), '')) = user_email) desc,
    c.created_at asc
  limit 1
  for update;

  if target_customer_id is null then
    insert into public.customers (
      shop_id, auth_user_id, name, email, phone, gender, dob,
      visit_count, total_spent, pending_amount, preferred_services
    ) values (
      target_shop_id, new.id, cust_name, user_email, '+91' || normalized_phone,
      cust_gender, cust_dob, 0, 0, 0, '{}'
    );
  else
    update public.customers
    set auth_user_id = new.id,
        name = cust_name,
        email = user_email,
        phone = '+91' || normalized_phone,
        gender = cust_gender,
        dob = coalesce(cust_dob, dob),
        updated_at = now()
    where id = target_customer_id
      and (auth_user_id is null or auth_user_id = new.id);
  end if;

  return new;
exception
  when unique_violation then
    -- A concurrent profile sync or an unreconciled CRM duplicate must not make
    -- Supabase Auth report "Database error saving new user".
    raise warning 'Customer auth sync deferred for user % because of a duplicate CRM record', new.id;
    return new;
  when others then
    raise warning 'Customer auth sync deferred for user %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.handle_customer_auth_sync() from public, anon, authenticated;

drop trigger if exists trg_customer_auth_sync on auth.users;
create trigger trg_customer_auth_sync
  after insert or update of email, raw_user_meta_data, email_confirmed_at on auth.users
  for each row
  execute function public.handle_customer_auth_sync();

-- Repair the post-verification fallback RPC as well. This covers existing auth
-- accounts and any trigger execution that was intentionally deferred.
create or replace function public.upsert_current_customer_profile(
  p_name text,
  p_phone text,
  p_gender text,
  p_dob date default null
)
returns public.customers
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  current_email text;
  email_confirmed timestamptz;
  normalized_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  target_shop_id bigint;
  target_customer_id uuid;
  result_row public.customers;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if exists (select 1 from public.profiles p where p.id = current_user_id) then
    raise exception 'Internal team accounts cannot create customer profiles';
  end if;

  select lower(nullif(trim(u.email), '')), u.email_confirmed_at
  into current_email, email_confirmed
  from auth.users u
  where u.id = current_user_id;

  if current_email is null or email_confirmed is null then
    raise exception 'A verified email is required';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'A valid full name is required'; end if;
  if normalized_phone !~ '^[6-9][0-9]{9}$' then raise exception 'A valid Indian mobile number is required'; end if;
  if p_gender not in ('male', 'female', 'other') then raise exception 'Invalid gender'; end if;
  if p_dob is not null and p_dob >= current_date then raise exception 'Date of birth must be in the past'; end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  select c.id into target_customer_id
  from public.customers c
  where c.auth_user_id = current_user_id
     or (
       c.shop_id = target_shop_id
       and c.auth_user_id is null
       and (
         lower(nullif(trim(c.email), '')) = current_email
         or (
           nullif(trim(c.email), '') is null
           and right(regexp_replace(c.phone, '\D', '', 'g'), 10) = normalized_phone
         )
       )
     )
  order by
    (c.auth_user_id = current_user_id) desc,
    (lower(nullif(trim(c.email), '')) = current_email) desc,
    c.created_at asc
  limit 1
  for update;

  if target_customer_id is null then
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
    where id = target_customer_id
      and (auth_user_id is null or auth_user_id = current_user_id)
    returning * into result_row;
  end if;

  if result_row.id is null then raise exception 'Customer profile could not be linked safely'; end if;
  return result_row;
end;
$$;

revoke all on function public.upsert_current_customer_profile(text, text, text, date) from public, anon;
grant execute on function public.upsert_current_customer_profile(text, text, text, date) to authenticated;

commit;
