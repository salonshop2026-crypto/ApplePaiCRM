create or replace function public.prevent_duplicate_shop_name()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  normalized_name text := lower(regexp_replace(trim(new.shop_name), '\s+', ' ', 'g'));
begin
  if normalized_name = '' then
    raise exception using errcode = '23514', message = 'Shop name is required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(normalized_name, 0));

  if exists (
    select 1
    from public.shops existing
    where existing.id is distinct from new.id
      and lower(regexp_replace(trim(existing.shop_name), '\s+', ' ', 'g')) = normalized_name
  ) then
    raise exception using errcode = '23505', message = 'Shop name already exists.';
  end if;

  new.shop_name := regexp_replace(trim(new.shop_name), '\s+', ' ', 'g');
  return new;
end;
$$;

drop trigger if exists shops_prevent_duplicate_name on public.shops;
create trigger shops_prevent_duplicate_name
before insert or update of shop_name on public.shops
for each row execute function public.prevent_duplicate_shop_name();
