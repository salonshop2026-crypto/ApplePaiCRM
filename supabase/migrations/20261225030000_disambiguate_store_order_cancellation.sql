begin;

-- Qualify target-table columns that also name RPC output fields.
do $fix$
declare
  current_definition text := pg_get_functiondef('public.set_store_order_status(uuid,text)'::regprocedure);
  corrected_definition text;
begin
  corrected_definition := replace(current_definition,
    'case when payment_status = ''completed'' then',
    'case when store_orders.payment_status = ''completed'' then');
  corrected_definition := replace(corrected_definition,
    'else payment_status end', 'else store_orders.payment_status end');
  corrected_definition := replace(corrected_definition,
    'when inventory_deducted_at is not null then',
    'when store_orders.inventory_deducted_at is not null then');
  if corrected_definition is distinct from current_definition then
    execute corrected_definition;
  end if;
end;
$fix$;

commit;
