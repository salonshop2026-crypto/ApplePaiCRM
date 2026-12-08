-- Reject duplicate branch names despite concurrent edits or different capitalization.
-- Check existing rows with: select lower(regexp_replace(btrim(shop_name), '\s+', ' ', 'g')), count(*) from public.shops group by 1 having count(*) > 1;
create unique index if not exists shops_name_unique_normalized
  on public.shops (lower(regexp_replace(btrim(shop_name), '\s+', ' ', 'g')));
