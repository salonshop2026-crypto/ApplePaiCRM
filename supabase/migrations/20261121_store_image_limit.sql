-- Keep the three-photo catalogue limit even for direct database writes.
alter table public.store_products
  drop constraint if exists store_products_max_three_images;

alter table public.store_products
  add constraint store_products_max_three_images
  check (cardinality(coalesce(images, '{}'::text[])) <= 3) not valid;

alter table public.store_products
  validate constraint store_products_max_three_images;
