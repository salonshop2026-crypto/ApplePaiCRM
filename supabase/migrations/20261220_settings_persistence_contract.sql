-- Durable Settings persistence for Admin and Manager accounts.
-- Passwords continue to be stored only by Supabase Auth, never in public tables.

create or replace function public.save_current_shop_settings(
  p_shop_id bigint,
  p_shop_name text,
  p_phone_number text,
  p_email text,
  p_address text
)
returns table (
  shop_id bigint,
  shop_name text,
  phone_number text,
  email text,
  address text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor public.profiles%rowtype;
  normalized_phone text;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  select * into actor from public.profiles where id = auth.uid() and is_active = true;
  if actor.id is null or actor.role not in ('ADMIN', 'MANAGER') then
    raise exception 'An active Admin or Manager account is required';
  end if;
  if p_shop_id is null or (actor.role = 'MANAGER' and actor.shop_id is distinct from p_shop_id) then
    raise exception 'You cannot update this shop';
  end if;
  if nullif(btrim(p_shop_name), '') is null or nullif(btrim(p_address), '') is null then
    raise exception 'Salon name, branch name, and address are required';
  end if;

  normalized_phone := regexp_replace(coalesce(p_phone_number, ''), '\D', '', 'g');
  if normalized_phone ~ '^91[6-9][0-9]{9}$' then
    normalized_phone := right(normalized_phone, 10);
  end if;
  if normalized_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit shop phone number';
  end if;
  if nullif(btrim(p_email), '') is not null
     and btrim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'Enter a valid shop email address';
  end if;

  return query
  update public.shops s
  set shop_name = btrim(p_shop_name),
      phone_number = normalized_phone,
      email = lower(nullif(btrim(p_email), '')),
      address = btrim(p_address),
      updated_at = now()
  where s.id = p_shop_id
  returning s.id, s.shop_name, s.phone_number, s.email, s.address, s.updated_at;

  if not found then
    raise exception 'The selected shop does not exist';
  end if;
end;
$$;

create or replace function public.save_own_profile_settings(
  p_full_name text,
  p_phone_number text,
  p_gender text
)
returns table (
  profile_id uuid,
  full_name text,
  phone_number text,
  gender text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor public.profiles%rowtype;
  normalized_phone text;
  normalized_gender text;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  select * into actor from public.profiles where id = auth.uid() and is_active = true;
  if actor.id is null or actor.role not in ('ADMIN', 'MANAGER') then
    raise exception 'An active Admin or Manager account is required';
  end if;
  if nullif(btrim(p_full_name), '') is null then
    raise exception 'Full name is required';
  end if;

  normalized_phone := regexp_replace(coalesce(p_phone_number, ''), '\D', '', 'g');
  if normalized_phone ~ '^91[6-9][0-9]{9}$' then
    normalized_phone := right(normalized_phone, 10);
  end if;
  if normalized_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit account phone number';
  end if;

  normalized_gender := nullif(btrim(p_gender), '');
  if normalized_gender is not null and normalized_gender not in ('Male', 'Female', 'Other') then
    raise exception 'Choose a supported gender value';
  end if;

  return query
  update public.profiles p
  set full_name = btrim(p_full_name),
      phone_number = normalized_phone,
      gender = normalized_gender,
      updated_at = now()
  where p.id = auth.uid()
  returning p.id, p.full_name, p.phone_number, p.gender, p.updated_at;

  if not found then
    raise exception 'Account profile was not found';
  end if;
end;
$$;

revoke all on function public.save_current_shop_settings(bigint, text, text, text, text) from public, anon;
revoke all on function public.save_own_profile_settings(text, text, text) from public, anon;
grant execute on function public.save_current_shop_settings(bigint, text, text, text, text) to authenticated;
grant execute on function public.save_own_profile_settings(text, text, text) to authenticated;

