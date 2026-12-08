begin;

create or replace function public.enforce_hero_carousel_upload_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(
    'hero_banners:' || coalesce(new.shop_id::text, 'public'),
    0
  ));

  if (
    select count(*)
    from public.hero_banners banner
    where banner.shop_id is not distinct from new.shop_id
  ) >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'You have reached the maximum Hero Carousel upload limit of 5 images. Please delete a carousel image to upload a new one.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_hero_carousel_upload_limit on public.hero_banners;
create trigger enforce_hero_carousel_upload_limit
before insert on public.hero_banners
for each row execute function public.enforce_hero_carousel_upload_limit();

create or replace function public.enforce_promotional_banner_upload_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('homepage_promotional_banners', 0));

  if (select count(*) from public.homepage_promotional_banners) >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'You have reached the maximum Promotional Banner upload limit of 5 banners. Please delete a promotional banner to upload a new one.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_promotional_banner_upload_limit on public.homepage_promotional_banners;
create trigger enforce_promotional_banner_upload_limit
before insert on public.homepage_promotional_banners
for each row execute function public.enforce_promotional_banner_upload_limit();

create or replace function public.enforce_salon_spaces_upload_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('homepage_salon_spaces', 0));

  if (select count(*) from public.homepage_salon_spaces) >= 20 then
    raise exception using
      errcode = 'P0001',
      message = 'You have reached the maximum Salon Spaces upload limit of 20 spaces. Please delete a salon space to upload a new one.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_salon_spaces_upload_limit on public.homepage_salon_spaces;
create trigger enforce_salon_spaces_upload_limit
before insert on public.homepage_salon_spaces
for each row execute function public.enforce_salon_spaces_upload_limit();

commit;
