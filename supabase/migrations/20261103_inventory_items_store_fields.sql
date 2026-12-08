-- Align legacy inventory_items schemas with the fields used when publishing
-- an inventory item to the public store. Existing rows are preserved.

begin;

alter table public.inventory_items
  add column if not exists sku text,
  add column if not exists unit text not null default 'pcs',
  add column if not exists cost numeric not null default 0;

comment on column public.inventory_items.sku is
  'Optional stock keeping unit used for inventory/store product matching.';
comment on column public.inventory_items.unit is
  'Inventory measurement unit, for example pcs, ml, or kg.';
comment on column public.inventory_items.cost is
  'Internal acquisition cost per inventory unit.';

commit;
