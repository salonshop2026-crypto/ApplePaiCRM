-- ====================================================================
-- G-SPIRIT SALON: PERSIST BUNDLED PUBLIC STYLES IN THE SHARED DATABASE
-- ====================================================================
-- Idempotent and non-destructive:
-- - Inserts the seven bundled showcase items into the authoritative public shop.
-- - Keeps existing database rows and all admin-created posts unchanged.
-- - Never deletes or rewrites an existing style with the same ID.

begin;

with target_shop as (
  select public.resolve_public_catalog_shop_id() as shop_id
)
insert into public.styles_showcase (
  id, shop_id, title, category, description, price, service_id,
  image_mode, before_image, after_image, video_url, is_published
)
select
  seed.id::uuid,
  target_shop.shop_id,
  seed.title,
  seed.category,
  seed.description,
  seed.price,
  seed.service_id,
  seed.image_mode,
  seed.before_image,
  seed.after_image,
  seed.video_url,
  true
from target_shop
cross join (values
  (
    '11111111-2222-4333-8444-555555555501',
    'Caramel Balayage Transformation',
    'Hair Transformation',
    'Seamless hand-painted warm caramel highlights with dimensional root shadow.',
    3499::numeric,
    '2',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754370/saloniq/public/general/gen_1580618672591-e.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754373/saloniq/public/general/gen_1560869713-7d0a.jpg',
    null::text
  ),
  (
    '11111111-2222-4333-8444-555555555502',
    'Textured Mid Fade & Crop',
    'Men''s Grooming',
    'Crisp blurry mid fade haircut transformation with messy matte texture.',
    599::numeric,
    '1',
    'video',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754376/saloniq/public/general/gen_1622286342621-4.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754376/saloniq/public/general/gen_1622286342621-4.jpg',
    'https://www.youtube.com/shorts/6SjDSZjsgF8'
  ),
  (
    '11111111-2222-4333-8444-555555555503',
    'Keratin Glass Hair Treatment',
    'Texture & Smoothing',
    'Intense anti-frizz smoothing ritual delivering mirror-shine hydration for 4 months.',
    4999::numeric,
    '5',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754434/saloniq/public/general/gen_1522337360788-8.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754436/saloniq/public/general/gen_1527799820374-d.jpg',
    null::text
  ),
  (
    '11111111-2222-4333-8444-555555555504',
    'Honey Blonde Luminous Waves',
    'Styling & Waves',
    'Bouncy, sun-drenched dimensional curls finished with high-gloss Moroccan argan serum.',
    1499::numeric,
    '4',
    'single',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754403/saloniq/public/general/gen_1519699047748-d.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754403/saloniq/public/general/gen_1519699047748-d.jpg',
    null::text
  ),
  (
    '11111111-2222-4333-8444-555555555505',
    'HydraFacial Dewy Skin Radiance',
    'Skin Rituals',
    'Vortex deep pore extraction, lactic exfoliation, and multi-peptide antioxidant infusion.',
    2999::numeric,
    '3',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754439/saloniq/public/general/gen_1544005313-94dd.jpg',
    'https://images.unsplash.com/photo-1512290900673-70020016a2a2?w=900&auto=format&fit=crop&q=85',
    null::text
  ),
  (
    '11111111-2222-4333-8444-555555555506',
    'French Bob & Curtain Fringe',
    'Precision Cuts',
    'Effortless Parisian blunt bob sculpted right at the jawline with wispy cheekbone curtain bangs.',
    1299::numeric,
    '1',
    'single',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754405/saloniq/public/general/gen_1595476108010-b.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754405/saloniq/public/general/gen_1595476108010-b.jpg',
    null::text
  ),
  (
    '11111111-2222-4333-8444-555555555507',
    'Sculpted Beard & Pompadour',
    'Beard & Hair',
    'Hot towel straight razor beard shaping matched with voluminous matte pompadour.',
    799::numeric,
    '6',
    'video',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754444/saloniq/public/general/gen_1519085360753-a.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754444/saloniq/public/general/gen_1519085360753-a.jpg',
    'https://www.youtube.com/shorts/E1I7OdAUFls'
  )
) as seed(
  id, title, category, description, price, service_id,
  image_mode, before_image, after_image, video_url
)
on conflict (id) do nothing;

commit;
