-- Public site decorations have one source of truth: Cloudinary URL rows.
alter table public.shops add column if not exists logo_url text;
alter table public.profiles add column if not exists photo_url text;
create table if not exists public.site_image_assets (
  asset_key text primary key,
  image_url text not null check (image_url ~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/'),
  updated_at timestamptz not null default now()
);
alter table public.site_image_assets enable row level security;
revoke all on public.site_image_assets from public, anon, authenticated;
grant select on public.site_image_assets to anon, authenticated;
grant insert, update, delete on public.site_image_assets to authenticated;
drop policy if exists site_image_assets_public_read on public.site_image_assets;
create policy site_image_assets_public_read on public.site_image_assets
  for select to anon, authenticated using (true);
drop policy if exists site_image_assets_admin_write on public.site_image_assets;
create policy site_image_assets_admin_write on public.site_image_assets
  for all to authenticated using (public.get_auth_user_role() = 'ADMIN')
  with check (public.get_auth_user_role() = 'ADMIN');

insert into public.site_image_assets (asset_key, image_url) values
  ('mens_services_showcase', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754292/saloniq/public/showcase/mens-services-showcase.jpg'),
  ('director_ambiance', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754532/saloniq/public/general/gen_1560066984-138d.jpg'),
  ('story_preview', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754535/saloniq/public/general/gen_1560066984-138d.jpg')
on conflict (asset_key) do nothing;

-- Preserve a logo already selected by the owner.
update public.shops set logo_url = 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754285/saloniq/public/branding/g-spirit-logo.png'
where id = 1 and nullif(trim(logo_url), '') is null;
