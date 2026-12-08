-- Let an authenticated CRM user save only their own verified Cloudinary photo.
-- Staff photos are kept in both records so the login avatar and staff directory agree.
create or replace function public.save_own_profile_photo(p_photo_url text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor public.profiles%rowtype;
  verified_url text := btrim(coalesce(p_photo_url, ''));
begin
  select * into actor from public.profiles where id = auth.uid() and is_active = true;
  if actor.id is null or actor.role not in ('ADMIN', 'MANAGER', 'STAFF') then
    raise exception 'An active CRM account is required';
  end if;
  if verified_url !~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/[^[:space:]]+$' then
    raise exception 'Upload a photo to the salon Cloudinary account first';
  end if;

  if actor.role = 'STAFF' then
    update public.staff_members
    set photo = verified_url
    where profile_user_id = actor.id and shop_id = actor.shop_id;
    if not found then
      raise exception 'Assigned staff record was not found';
    end if;
  end if;

  update public.profiles
  set photo_url = verified_url, updated_at = now()
  where id = actor.id;
  return verified_url;
end;
$$;

revoke all on function public.save_own_profile_photo(text) from public, anon;
grant execute on function public.save_own_profile_photo(text) to authenticated;

-- Admin edits of staff_members.photo must also update the linked login avatar.
create or replace function public.sync_staff_profile_photo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.profile_user_id is not null and new.photo is distinct from old.photo then
    update public.profiles
    set photo_url = new.photo, updated_at = now()
    where id = new.profile_user_id and role = 'STAFF';
  end if;
  return new;
end;
$$;

drop trigger if exists staff_profile_photo_sync on public.staff_members;
create trigger staff_profile_photo_sync
after update of photo on public.staff_members
for each row execute function public.sync_staff_profile_photo();
