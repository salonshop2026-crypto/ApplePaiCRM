begin;

-- Managers and staff always sign in with a unique 10-digit Indian mobile
-- number. Email remains a contact/recovery address, never the CRM username.
create or replace function public.normalize_crm_mobile(value text)
returns text
language sql
immutable
strict
as $$
  select case
    when regexp_replace(value, '\D', '', 'g') ~ '^91[6-9][0-9]{9}$'
      then right(regexp_replace(value, '\D', '', 'g'), 10)
    when regexp_replace(value, '\D', '', 'g') ~ '^[6-9][0-9]{9}$'
      then regexp_replace(value, '\D', '', 'g')
    else null
  end
$$;

create temporary table crm_staff_mobile_backfill (
  staff_id uuid primary key,
  mobile text not null unique
) on commit drop;

do $$
declare
  staff_record record;
  candidate text;
  generated_number bigint := 7000000001;
begin
  for staff_record in
    select id, profile_user_id, phone_number, user_name
    from public.staff_members
    order by created_at nulls last, id
  loop
    candidate := coalesce(
      public.normalize_crm_mobile(staff_record.phone_number),
      public.normalize_crm_mobile(staff_record.user_name)
    );

    if candidate is null
       or exists (select 1 from crm_staff_mobile_backfill where mobile = candidate)
       or exists (
         select 1
         from auth.users auth_user
         where auth_user.phone = '+91' || candidate
           and auth_user.id is distinct from staff_record.profile_user_id
       ) then
      loop
        candidate := generated_number::text;
        generated_number := generated_number + 1;
        exit when not exists (select 1 from crm_staff_mobile_backfill where mobile = candidate)
          and not exists (
            select 1 from public.profiles
            where public.normalize_crm_mobile(phone_number) = candidate
               or public.normalize_crm_mobile(user_name) = candidate
          )
          and not exists (
            select 1 from auth.users
            where phone = '+91' || candidate
          );
      end loop;
    end if;

    insert into crm_staff_mobile_backfill(staff_id, mobile)
    values (staff_record.id, candidate);
  end loop;
end
$$;

update public.staff_members staff
set phone_number = mobile.mobile,
    user_name = mobile.mobile
from crm_staff_mobile_backfill mobile
where mobile.staff_id = staff.id;

create temporary table crm_profile_mobile_backfill (
  profile_id uuid primary key,
  mobile text not null unique
) on commit drop;

do $$
declare
  profile_record record;
  candidate text;
  generated_number bigint := 8000000001;
begin
  for profile_record in
    select profile.id, profile.role, profile.phone_number, profile.user_name,
           staff.phone_number as staff_phone,
           shop.manager_phone
    from public.profiles profile
    left join public.staff_members staff on staff.profile_user_id = profile.id
    left join public.shops shop on shop.manager_id = profile.id
    where profile.role in ('MANAGER', 'STAFF')
    order by profile.created_at nulls last, profile.id
  loop
    candidate := coalesce(
      public.normalize_crm_mobile(profile_record.staff_phone),
      public.normalize_crm_mobile(profile_record.phone_number),
      public.normalize_crm_mobile(profile_record.manager_phone),
      public.normalize_crm_mobile(profile_record.user_name)
    );

    if candidate is null
       or exists (select 1 from crm_profile_mobile_backfill where mobile = candidate)
       or exists (
         select 1
         from auth.users auth_user
         where auth_user.phone = '+91' || candidate
           and auth_user.id <> profile_record.id
       )
       or (profile_record.role = 'MANAGER' and exists (
         select 1 from crm_staff_mobile_backfill where mobile = candidate
       )) then
      loop
        candidate := generated_number::text;
        generated_number := generated_number + 1;
        exit when not exists (select 1 from crm_profile_mobile_backfill where mobile = candidate)
          and not exists (select 1 from crm_staff_mobile_backfill where mobile = candidate)
          and not exists (
            select 1 from auth.users
            where id <> profile_record.id and phone = '+91' || candidate
          );
      end loop;
    end if;

    insert into crm_profile_mobile_backfill(profile_id, mobile)
    values (profile_record.id, candidate);
  end loop;
end
$$;

update public.profiles profile
set phone_number = mobile.mobile,
    user_name = mobile.mobile,
    updated_at = now()
from crm_profile_mobile_backfill mobile
where mobile.profile_id = profile.id;

update public.staff_members staff
set phone_number = mobile.mobile,
    user_name = mobile.mobile
from crm_profile_mobile_backfill mobile
where staff.profile_user_id = mobile.profile_id;

update public.shops shop
set manager_phone = mobile.mobile,
    updated_at = now()
from crm_profile_mobile_backfill mobile
where shop.manager_id = mobile.profile_id;

-- Supabase password sign-in by phone resolves auth.users.phone. Existing email
-- identities remain available for recovery, while CRM login uses the mobile.
update auth.users auth_user
set phone = '+91' || mobile.mobile,
    phone_confirmed_at = coalesce(auth_user.phone_confirmed_at, now()),
    updated_at = now(),
    raw_user_meta_data = coalesce(auth_user.raw_user_meta_data, '{}'::jsonb)
      || jsonb_build_object('phone_number', mobile.mobile)
from crm_profile_mobile_backfill mobile
where auth_user.id = mobile.profile_id;

create or replace function public.enforce_crm_mobile_identity()
returns trigger
language plpgsql
as $$
declare
  mobile text;
begin
  if new.role in ('MANAGER', 'STAFF') then
    mobile := public.normalize_crm_mobile(coalesce(new.phone_number, new.user_name));
    if mobile is null then
      raise exception 'Manager and staff accounts require a valid 10-digit mobile number';
    end if;
    new.phone_number := mobile;
    new.user_name := mobile;
  end if;
  return new;
end
$$;

drop trigger if exists profiles_enforce_crm_mobile_identity on public.profiles;
create trigger profiles_enforce_crm_mobile_identity
before insert or update of role, phone_number, user_name on public.profiles
for each row execute function public.enforce_crm_mobile_identity();

create or replace function public.enforce_staff_mobile_identity()
returns trigger
language plpgsql
as $$
declare
  mobile text;
begin
  mobile := public.normalize_crm_mobile(coalesce(new.phone_number, new.user_name));
  if mobile is null then
    raise exception 'Staff members require a valid 10-digit mobile number';
  end if;
  new.phone_number := mobile;
  new.user_name := mobile;
  return new;
end
$$;

drop trigger if exists staff_members_enforce_mobile_identity on public.staff_members;
create trigger staff_members_enforce_mobile_identity
before insert or update of phone_number, user_name on public.staff_members
for each row execute function public.enforce_staff_mobile_identity();

create unique index if not exists profiles_crm_mobile_username_unique
  on public.profiles (user_name)
  where role in ('MANAGER', 'STAFF');

create unique index if not exists staff_members_mobile_username_unique
  on public.staff_members (user_name);

notify pgrst, 'reload schema';
commit;
