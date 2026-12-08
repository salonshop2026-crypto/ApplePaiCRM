-- Enable live admin/manager expense dashboard updates for inserts, edits, and deletes.
do $$
begin
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) and not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'operational_expenses'
  ) then
    alter publication supabase_realtime add table public.operational_expenses;
  end if;
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) and not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'inventory_stock_ledger'
  ) then
    alter publication supabase_realtime add table public.inventory_stock_ledger;
  end if;
end
$$;
