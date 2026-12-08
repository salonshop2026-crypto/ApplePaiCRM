-- Repair production databases that still have the legacy store order status
-- check constraint. The previous migration intentionally swallowed DDL errors,
-- which could leave accepted/ready_for_pickup blocked without surfacing failure.

begin;

lock table public.store_orders in share row exclusive mode;

alter table public.store_orders
  drop constraint if exists store_orders_order_status_check;

alter table public.store_orders
  add constraint store_orders_order_status_check
  check (
    order_status in (
      'pending',
      'accepted',
      'processing',
      'ready_for_pickup',
      'completed',
      'cancelled'
    )
  );

commit;
