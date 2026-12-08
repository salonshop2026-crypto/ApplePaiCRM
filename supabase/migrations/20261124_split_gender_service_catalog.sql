-- Keep existing service IDs for historical bookings, but give each catalog
-- its own service row and photo. Run after gender-specific photo columns exist.
begin;

drop index if exists public.services_shop_name_uidx;
create unique index if not exists services_shop_name_gender_uidx
  on public.services (shop_id, service_name, gender_applicable);

insert into public.services (
  shop_id, service_name, category, description, total_price,
  duration_minutes, gender_applicable, photo_url, is_active,
  is_featured, display_order, badge, price_max, price_type,
  price_notes, variants
)
select
  shop_id, service_name, category, description, total_price,
  duration_minutes, 'FEMALE', nullif(photo_url_women, ''), is_active,
  is_featured, display_order, badge, price_max, price_type,
  price_notes, variants
from public.services
where gender_applicable = 'UNISEX'
on conflict (shop_id, service_name, gender_applicable) do nothing;

update public.services
set gender_applicable = 'MALE',
    photo_url = coalesce(nullif(photo_url_men, ''), photo_url),
    photo_url_men = null,
    photo_url_women = null,
    updated_at = now()
where gender_applicable = 'UNISEX';

-- New branches must copy both catalog rows; the old conflict target used
-- service name alone and would omit one gender after the index change.
create or replace function public.seed_branch_booking_services(target_shop_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare source_shop_id bigint;
begin
  select public_catalog_shop_id into source_shop_id
  from public.app_settings where singleton = true;
  if source_shop_id is null or target_shop_id = source_shop_id then return; end if;

  insert into public.services (
    shop_id, service_name, category, description, total_price,
    duration_minutes, gender_applicable, photo_url, is_active,
    is_featured, display_order, badge, price_max, price_type,
    price_notes, variants
  )
  select target_shop_id, service_name, category, description, total_price,
    duration_minutes, gender_applicable, photo_url, is_active,
    is_featured, display_order, badge, price_max, price_type,
    price_notes, variants
  from public.services
  where shop_id = source_shop_id and is_active = true
  on conflict (shop_id, service_name, gender_applicable) do nothing;
end;
$$;

notify pgrst, 'reload schema';
commit;
