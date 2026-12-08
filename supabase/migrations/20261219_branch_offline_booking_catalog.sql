-- Give every operational branch its own service IDs for offline bookings.
-- Existing branch-specific services and prices remain untouched.
begin;

create or replace function public.seed_branch_booking_services(target_shop_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  source_shop_id bigint;
begin
  select public_catalog_shop_id into source_shop_id
  from public.app_settings where singleton = true;

  if source_shop_id is null or target_shop_id = source_shop_id then
    return;
  end if;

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

revoke all on function public.seed_branch_booking_services(bigint) from public, anon, authenticated;

select public.seed_branch_booking_services(id)
from public.shops
where id <> (select public_catalog_shop_id from public.app_settings where singleton = true);

create or replace function public.seed_new_branch_booking_services()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_branch_booking_services(new.id);
  return new;
end;
$$;

drop trigger if exists seed_new_branch_booking_services on public.shops;
create trigger seed_new_branch_booking_services
after insert on public.shops
for each row execute function public.seed_new_branch_booking_services();

commit;
