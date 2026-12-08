-- Atomically settle customer balances that predate appointment-linked billing.
-- Linked appointment invoices must continue through record_appointment_payment.
begin;

create table if not exists public.customer_balance_settlements (
  request_id uuid primary key,
  shop_id bigint not null references public.shops(id),
  customer_id uuid not null references public.customers(id),
  source_tally_id uuid references public.tally_items(id),
  receipt_id uuid not null references public.tally_items(id),
  amount numeric(12,2) not null check (amount > 0),
  expected_pending numeric(12,2) not null check (expected_pending >= amount),
  payment_method text not null check (payment_method in ('cash', 'card', 'upi')),
  actor_id uuid not null references auth.users(id),
  response jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.customer_balance_settlements enable row level security;
revoke all on public.customer_balance_settlements from public, anon, authenticated;

create or replace function public.settle_customer_pending_balance(
  p_customer_id uuid,
  p_amount numeric,
  p_expected_pending numeric,
  p_payment_method text,
  p_request_id uuid,
  p_source_tally_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_customer public.customers%rowtype;
  source_bill public.tally_items%rowtype;
  previous_request public.customer_balance_settlements%rowtype;
  receipt public.tally_items%rowtype;
  remaining numeric(12,2);
  answer jsonb;
  local_now timestamp := timezone('Asia/Kolkata', now());
begin
  if auth.uid() is null or p_request_id is null then
    raise exception 'Verified identity and request ID are required';
  end if;
  if p_amount is null or p_expected_pending is null
     or p_amount::text in ('NaN', 'Infinity', '-Infinity')
     or p_expected_pending::text in ('NaN', 'Infinity', '-Infinity')
     or p_amount <= 0 or round(p_amount, 2) <> p_amount
     or p_expected_pending < p_amount or round(p_expected_pending, 2) <> p_expected_pending
     or p_payment_method is null or p_payment_method not in ('cash', 'card', 'upi') then
    raise exception 'Enter a valid balance and payment method';
  end if;

  select * into previous_request
  from public.customer_balance_settlements
  where request_id = p_request_id;
  if found then
    if previous_request.customer_id <> p_customer_id
       or previous_request.amount <> p_amount
       or previous_request.expected_pending <> p_expected_pending
       or previous_request.payment_method <> p_payment_method
       or previous_request.source_tally_id is distinct from p_source_tally_id
       or previous_request.actor_id <> auth.uid() then
      raise exception 'Request ID was already used for another settlement';
    end if;
    return previous_request.response;
  end if;

  select * into target_customer
  from public.customers
  where id = p_customer_id
  for update;
  if not found then raise exception 'Customer was not found'; end if;

  if target_customer.pending_amount <> p_expected_pending then
    raise exception using errcode = '40001',
      message = 'Customer balance changed. Reload before marking it paid.';
  end if;
  if p_amount > target_customer.pending_amount then
    raise exception 'Payment exceeds the current customer balance';
  end if;

  if not coalesce(
    public.is_admin()
    or (public.get_auth_user_role() = 'MANAGER'
      and target_customer.shop_id = public.current_authorized_shop_id()),
    false
  ) then
    raise exception 'Not authorized to settle this branch';
  end if;

  if target_customer.pending_amount <> p_expected_pending then
    raise exception using errcode = '40001',
      message = 'Customer balance changed. Reload before marking it paid.';
  end if;
  if p_amount > target_customer.pending_amount then
    raise exception 'Payment exceeds the outstanding customer balance';
  end if;

  if p_source_tally_id is not null then
    select * into source_bill
    from public.tally_items
    where id = p_source_tally_id
    for update;
    if not found
       or source_bill.shop_id <> target_customer.shop_id
       or source_bill.appointment_id is not null
       or source_bill.payment_status <> 'pending'
       or source_bill.total_cost <> p_amount
       or regexp_replace(coalesce(source_bill.customer_phone, ''), '\D', '', 'g')
          <> regexp_replace(coalesce(target_customer.phone, ''), '\D', '', 'g') then
      raise exception 'The original pending bill changed. Reload before marking it paid.';
    end if;

    update public.tally_items
    set payment_status = 'completed', payment_method = p_payment_method,
        payment_date = local_now::date, updated_at = now()
    where id = source_bill.id
    returning * into receipt;
  else
    insert into public.tally_items (
      id, shop_id, entry_date, entry_time, customer_name, customer_phone,
      staff_name, services, total_cost, payment_method, payment_status, payment_date
    ) values (
      p_request_id, target_customer.shop_id, local_now::date, local_now::time,
      target_customer.name, target_customer.phone, 'Balance settlement',
      jsonb_build_array(jsonb_build_object(
        'name', 'Previous outstanding balance', 'price', p_amount
      )),
      p_amount, p_payment_method, 'completed', local_now::date
    ) returning * into receipt;
  end if;

  remaining := target_customer.pending_amount - p_amount;
  update public.customers
  set pending_amount = remaining,
      total_spent = total_spent + p_amount,
      updated_at = now()
  where id = target_customer.id and shop_id = target_customer.shop_id
  returning * into target_customer;

  answer := jsonb_build_object(
    'request_id', p_request_id,
    'customer_id', target_customer.id,
    'shop_id', target_customer.shop_id,
    'settled_amount', p_amount,
    'pending_amount', target_customer.pending_amount,
    'total_spent', target_customer.total_spent,
    'receipt_id', receipt.id,
    'payment_method', p_payment_method,
    'settled_at', now()
  );

  insert into public.customer_balance_settlements (
    request_id, shop_id, customer_id, source_tally_id, receipt_id,
    amount, expected_pending, payment_method, actor_id, response
  ) values (
    p_request_id, target_customer.shop_id, target_customer.id, p_source_tally_id,
    receipt.id, p_amount, p_expected_pending, p_payment_method, auth.uid(), answer
  );

  return answer;
end;
$$;

revoke all on function public.settle_customer_pending_balance(uuid,numeric,numeric,text,uuid,uuid)
  from public, anon;
grant execute on function public.settle_customer_pending_balance(uuid,numeric,numeric,text,uuid,uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
