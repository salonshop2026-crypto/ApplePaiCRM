-- Apply before deploying the frontend that no longer uses hardcoded site images.
-- Recreates missing public asset rows without replacing owner-edited URLs.
begin;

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
create policy site_image_assets_public_read on public.site_image_assets for select to anon, authenticated using (true);
drop policy if exists site_image_assets_admin_write on public.site_image_assets;
create policy site_image_assets_admin_write on public.site_image_assets for all to authenticated
  using (public.get_auth_user_role() = 'ADMIN') with check (public.get_auth_user_role() = 'ADMIN');

insert into public.site_image_assets (asset_key, image_url) values
  ('mens_services_showcase', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754292/saloniq/public/showcase/mens-services-showcase.jpg'),
  ('director_ambiance', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754532/saloniq/public/general/gen_1560066984-138d.jpg'),
  ('story_preview', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754535/saloniq/public/general/gen_1560066984-138d.jpg')
on conflict (asset_key) do nothing;

insert into salon_v2.site_assets (asset_key, title, image_url, image_public_id, alt_text) values
  ('mens_services_showcase', 'Men services showcase', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754292/saloniq/public/showcase/mens-services-showcase.jpg', 'saloniq/public/showcase/mens-services-showcase.jpg', 'Men services at G-Spirit Salon'),
  ('director_ambiance', 'Director ambiance', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754532/saloniq/public/general/gen_1560066984-138d.jpg', 'saloniq/public/general/gen_1560066984-138d.jpg', 'G-Spirit Salon ambiance'),
  ('story_preview', 'Story preview', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754535/saloniq/public/general/gen_1560066984-138d.jpg', 'saloniq/public/general/gen_1560066984-138d.jpg', 'G-Spirit Salon story')
on conflict (asset_key) do nothing;

-- The video thumbnails have already been copied to Cloudinary in salon_v2.
-- Reuse those verified URLs in the active legacy rows; keep video links intact.
update public.styles_showcase as legacy
set before_image = target.primary_image_url,
    after_image = target.primary_image_url
from salon_v2.style_showcase_items as target
where target.id = legacy.id
  and legacy.image_mode = 'video'
  and legacy.before_image like '%supabase.co/storage/v1/object/%'
  and target.primary_image_url ~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/';

-- The original HydraFacial after photo is an external stock image, not an
-- owner-supplied result. Present the verified Cloudinary before photo as a
-- single image until the owner uploads a real after photo.
update public.styles_showcase
set image_mode = 'single', after_image = before_image
where id = '11111111-2222-4333-8444-555555555505'
  and after_image like 'https://images.unsplash.com/%'
  and before_image ~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/';

update salon_v2.style_showcase_items
set media_type_code = 'single_image',
    primary_image_url = before_image_url,
    primary_image_public_id = before_image_public_id,
    before_image_url = null,
    before_image_public_id = null,
    after_image_url = null,
    after_image_public_id = null
where id = '11111111-2222-4333-8444-555555555505'
  and after_image_url like 'https://images.unsplash.com/%'
  and before_image_url ~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/';

commit;
