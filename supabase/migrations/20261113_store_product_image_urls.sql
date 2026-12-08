-- Persist every store product photo reference. Image bytes remain in Cloudinary.
begin;

alter table public.store_products
  add column if not exists images text[] not null default '{}';

update public.store_products
set images = array[image]
where cardinality(images) = 0
  and image ~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/';

create or replace function public.publish_store_product_from_inventory_with_images(
  p_shop_id bigint,
  p_inventory_item_id text,
  p_name text,
  p_category text,
  p_brand text,
  p_sku text,
  p_unit text,
  p_stock integer,
  p_cost numeric,
  p_price numeric,
  p_image text,
  p_images text[],
  p_description text,
  p_status text
)
returns public.store_products
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  published public.store_products%rowtype;
  image_url text;
begin
  if cardinality(coalesce(p_images, '{}'::text[])) > 3 then
    raise exception 'A product can have at most three photos';
  end if;
  foreach image_url in array coalesce(p_images, '{}'::text[]) loop
    if image_url !~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/' then
      raise exception 'Product photos must be salon Cloudinary URLs';
    end if;
  end loop;
  if cardinality(coalesce(p_images, '{}'::text[])) > 0 and p_image is distinct from p_images[1] then
    raise exception 'Primary product photo must be the first photo';
  end if;
  published := public.publish_store_product_from_inventory(
    p_shop_id, p_inventory_item_id, p_name, p_category, p_brand, p_sku,
    p_unit, p_stock, p_cost, p_price, p_image, p_description, p_status
  );
  update public.store_products
  set images = coalesce(p_images, '{}'::text[])
  where id = published.id and shop_id = p_shop_id
  returning * into published;
  if not found then raise exception 'Product photo save was not confirmed'; end if;
  return published;
end;
$$;

revoke all on function public.publish_store_product_from_inventory_with_images(bigint, text, text, text, text, text, text, integer, numeric, numeric, text, text[], text, text) from public, anon;
grant execute on function public.publish_store_product_from_inventory_with_images(bigint, text, text, text, text, text, text, integer, numeric, numeric, text, text[], text, text) to authenticated;

commit;
