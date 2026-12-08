-- Customer cards are a read model. Derive their business counters from the
-- authoritative appointment/payment/order records so copied client projects
-- do not depend on counters being manually maintained by every write path.
begin;

create or replace function public.get_customer_live_metrics(
  p_shop_id bigint default null
)
returns table(
  customer_id uuid,
  visit_count bigint,
  total_spent numeric,
  pending_amount numeric,
  last_visit timestamptz,
  completed_orders_count bigint,
  cancelled_orders_count bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  caller_role text;
  target_shop_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  caller_role := public.get_auth_user_role();
  if public.is_admin() then
    target_shop_id := p_shop_id;
  elsif caller_role in ('MANAGER', 'STAFF') then
    target_shop_id := public.current_authorized_shop_id();
    if p_shop_id is not null and p_shop_id <> target_shop_id then
      raise exception 'Not authorized for this branch';
    end if;
  else
    raise exception 'Not authorized to view customer business metrics';
  end if;

  return query
  select
    customer.id as customer_id,
    coalesce(appointment_metrics.visit_count, 0)::bigint as visit_count,
    coalesce(appointment_metrics.total_spent, 0)::numeric as total_spent,
    coalesce(customer.pending_amount, 0)::numeric as pending_amount,
    appointment_metrics.last_visit as last_visit,
    coalesce(order_metrics.completed_orders_count, 0)::bigint as completed_orders_count,
    coalesce(order_metrics.cancelled_orders_count, 0)::bigint as cancelled_orders_count
  from public.customers customer
  left join lateral (
    select
      count(*) filter (where appointment.status = 'completed')::bigint as visit_count,
      coalesce(sum(appointment.paid_amount) filter (
        where appointment.status <> 'cancelled'
          and coalesce(appointment.payment_status, 'pending') in ('completed', 'partial')
      ), 0)::numeric as total_spent,
      max(appointment.appointment_date::timestamptz) filter (
        where appointment.status = 'completed'
      ) as last_visit
    from public.appointments appointment
    where appointment.shop_id = customer.shop_id
      and (
        appointment.customer_id = customer.id
        or (
          appointment.customer_id is null
          and right(regexp_replace(coalesce(appointment.customer_phone, ''), '\D', '', 'g'), 10)
              = right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
        )
      )
  ) appointment_metrics on true
  left join lateral (
    select
      count(*) filter (where store_order.order_status = 'completed')::bigint as completed_orders_count,
      count(*) filter (where store_order.order_status = 'cancelled')::bigint as cancelled_orders_count
    from public.store_orders store_order
    where store_order.shop_id = customer.shop_id
      and (
        store_order.customer_id = customer.id
        or (
          store_order.customer_id is null
          and right(regexp_replace(coalesce(store_order.customer_phone, ''), '\D', '', 'g'), 10)
              = right(regexp_replace(coalesce(customer.phone, ''), '\D', '', 'g'), 10)
        )
      )
  ) order_metrics on true
  where target_shop_id is null or customer.shop_id = target_shop_id
  order by customer.created_at desc, customer.id;
end;
$$;

revoke all on function public.get_customer_live_metrics(bigint) from public, anon;
grant execute on function public.get_customer_live_metrics(bigint) to authenticated;

-- Realtime invalidation is part of this read model's contract. Existing
-- projects may already have these tables in the publication, so keep it
-- idempotent for repeated/client-project setup.
do $$
declare
  target_table text;
begin
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) then
    foreach target_table in array array['customers', 'appointments', 'tally_items', 'store_orders'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = target_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
