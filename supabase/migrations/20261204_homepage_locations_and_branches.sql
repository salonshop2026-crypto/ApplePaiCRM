-- Admin-managed homepage destination. Public salon branches remain connected
-- directly to the operational shops table as their single source of truth.
begin;

alter table public.shops add column if not exists map_url text;

create table if not exists public.homepage_location_settings (
  singleton boolean primary key default true check (singleton = true),
  main_shop_map_url text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.homepage_location_settings(singleton, main_shop_map_url)
values (true, '')
on conflict (singleton) do nothing;

alter table public.homepage_location_settings enable row level security;

drop policy if exists homepage_location_settings_public_read on public.homepage_location_settings;
create policy homepage_location_settings_public_read
  on public.homepage_location_settings for select to anon, authenticated using (true);

drop policy if exists homepage_location_settings_admin_manage on public.homepage_location_settings;
create policy homepage_location_settings_admin_manage
  on public.homepage_location_settings for all to authenticated
  using (public.get_auth_user_role() = 'ADMIN')
  with check (public.get_auth_user_role() = 'ADMIN');

grant select on public.homepage_location_settings to anon, authenticated;
grant insert, update, delete on public.homepage_location_settings to authenticated;

notify pgrst, 'reload schema';
commit;
