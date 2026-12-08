-- Corrective migration for installations that already ran 20261204.
-- The shops table is the single source of truth for CRM and public branches.
begin;
alter table public.shops add column if not exists map_url text;
notify pgrst, 'reload schema';
commit;
