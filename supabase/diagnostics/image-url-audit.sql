-- Read-only audit after applying image migrations. No image bytes are returned.
with image_references(source, image_url) as (
  select 'shops.logo_url', logo_url from public.shops
  union all select 'profiles.photo_url', photo_url from public.profiles
  union all select 'staff_members.photo', photo from public.staff_members
  union all select 'customers.photo', photo from public.customers
  union all select 'services.photo_url', photo_url from public.services
  union all select 'inventory_items.image', image from public.inventory_items
  union all select 'store_products.image', image from public.store_products
  union all select 'store_products.images', unnest(images) from public.store_products
  union all select 'styles_showcase.before_image', before_image from public.styles_showcase
  union all select 'styles_showcase.after_image', after_image from public.styles_showcase
  union all select 'hero_banners.image_url', image_url from public.hero_banners
  union all select 'hero_banners.mobile_image_url', mobile_image_url from public.hero_banners
  union all select 'homepage_director_content.photo_url', photo_url from public.homepage_director_content
  union all select 'homepage_promotional_banners.image_url', image_url from public.homepage_promotional_banners
  union all select 'homepage_salon_spaces.image_url', image_url from public.homepage_salon_spaces
  union all select 'site_image_assets.image_url', image_url from public.site_image_assets
)
select source,
       count(*) filter (where nullif(trim(image_url), '') is not null) as populated,
       count(*) filter (where image_url like 'https://res.cloudinary.com/wnxreq2w/image/upload/%') as cloudinary_images,
       count(*) filter (where image_url like 'data:%') as inline_image_data,
       count(*) filter (where image_url ilike '%supabase%/storage/%') as supabase_storage_urls,
       count(*) filter (where nullif(trim(image_url), '') is not null
                        and image_url not like 'https://res.cloudinary.com/wnxreq2w/image/upload/%'
                        and image_url not like 'data:%'
                        and image_url not ilike '%supabase%/storage/%') as other_urls
from image_references group by source order by source;

-- Any image objects remaining in Supabase Storage need separate migration or review.
select bucket_id, count(*) as objects
from storage.objects
group by bucket_id order by bucket_id;
