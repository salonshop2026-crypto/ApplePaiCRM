-- The transactional inventory RPC reads and copies inventory_items.supplier.
-- Some existing projects were created from the earlier schema that only had brand.
alter table public.inventory_items
  add column if not exists supplier text;

comment on column public.inventory_items.supplier is
  'Optional supplier name retained separately from the product brand.';

notify pgrst, 'reload schema';
