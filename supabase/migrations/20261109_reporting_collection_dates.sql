-- Preserve actual store collection dates separately from order creation.
begin;
alter table public.store_orders add column if not exists payment_collected_at timestamptz;
-- Existing completion markers are the only available historical collection evidence.
update public.store_orders set payment_collected_at=inventory_deducted_at
where payment_status='completed' and payment_collected_at is null and inventory_deducted_at is not null;
create or replace function public.guard_store_collection_date()
returns trigger language plpgsql set search_path=public,pg_temp as $$ begin
  if current_user in ('anon','authenticated') then
    if tg_op='INSERT' then
      if new.payment_status='completed' or new.payment_collected_at is not null or new.inventory_deducted_at is not null then raise exception 'Use the store order operation'; end if;
    elsif new.payment_status is distinct from old.payment_status or new.payment_collected_at is distinct from old.payment_collected_at or new.inventory_deducted_at is distinct from old.inventory_deducted_at or new.order_status is distinct from old.order_status then raise exception 'Use the store order operation'; end if;
  end if;
  if tg_op='INSERT' then
    if new.payment_status='completed' then new.payment_collected_at:=now(); end if;
  elsif new.payment_status='completed' and old.payment_status is distinct from 'completed' then new.payment_collected_at:=now();
  elsif new.payment_status='completed' then new.payment_collected_at:=old.payment_collected_at;
  end if;
  return new;
end $$;
drop trigger if exists store_collection_date_guard on public.store_orders;
create trigger store_collection_date_guard before insert or update on public.store_orders for each row execute function public.guard_store_collection_date();
notify pgrst,'reload schema';
commit;
