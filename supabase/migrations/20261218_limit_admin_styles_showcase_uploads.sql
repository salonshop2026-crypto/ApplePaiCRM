begin;

-- The public styles showcase is owned by Admin. Managers can view the public
-- result through the customer site, but they cannot create or modify entries.
drop policy if exists admin_manage_styles on public.styles_showcase;
drop policy if exists shop_isolated_authenticated_manage on public.styles_showcase;
drop policy if exists admin_manager_shop_manage on public.styles_showcase;
drop policy if exists styles_admin_manage on public.styles_showcase;
drop policy if exists public_read_published_styles on public.styles_showcase;

create policy public_read_published_styles
on public.styles_showcase
for select
to anon, authenticated
using (
  shop_id = public.resolve_public_catalog_shop_id()
  and is_published is true
);

create policy styles_admin_manage
on public.styles_showcase
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Serialize inserts per shop so simultaneous requests cannot exceed the cap.
create or replace function public.enforce_styles_showcase_upload_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(new.shop_id);

  if (
    select count(*)
    from public.styles_showcase style
    where style.shop_id = new.shop_id
  ) >= 130 then
    raise exception using
      errcode = 'P0001',
      message = 'You have reached the maximum styles upload limit of 130 styles, so please delete some styles to upload new styles.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_styles_showcase_upload_limit on public.styles_showcase;
create trigger enforce_styles_showcase_upload_limit
before insert on public.styles_showcase
for each row
execute function public.enforce_styles_showcase_upload_limit();

commit;
