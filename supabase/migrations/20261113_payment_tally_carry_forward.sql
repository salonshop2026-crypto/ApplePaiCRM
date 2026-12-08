-- Month-scoped, idempotent Payment Tally settlement with optional carry-forward.
begin;

alter table public.staff_expenses
  add column if not exists deferred_to_month date;

alter table public.staff_expenses
  drop constraint if exists staff_expenses_deferred_to_month_check;
alter table public.staff_expenses
  add constraint staff_expenses_deferred_to_month_check
  check (deferred_to_month is null or deferred_to_month = date_trunc('month', deferred_to_month)::date);

create index if not exists staff_expenses_deferred_month_idx
  on public.staff_expenses(shop_id, staff_id, deferred_to_month)
  where deferred_to_month is not null;

create table if not exists public.payment_tally_settlements (
  request_id uuid primary key,
  shop_id bigint not null,
  staff_id uuid not null references public.staff_members(id),
  settlement_month date not null check (settlement_month = date_trunc('month', settlement_month)::date),
  actor_id uuid not null,
  carry_expenses boolean not null,
  carry_loan boolean not null,
  expense_amount numeric(12,2) not null check (expense_amount >= 0),
  loan_amount numeric(12,2) not null check (loan_amount >= 0),
  response jsonb not null,
  created_at timestamptz not null default now(),
  unique (shop_id, staff_id, settlement_month)
);

alter table public.payment_tally_settlements enable row level security;
revoke all on public.payment_tally_settlements from public, anon, authenticated;

create or replace function public.settle_payment_tally_month(
  p_request_id uuid,
  p_shop_id bigint,
  p_staff_id uuid,
  p_settlement_month date,
  p_carry_expenses boolean,
  p_carry_loan boolean,
  p_expected_expense_amount numeric,
  p_loan_amount numeric,
  p_expected_credit_revision bigint
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  person public.staff_members%rowtype;
  prior public.payment_tally_settlements%rowtype;
  month_start date;
  next_month date;
  actual_expenses numeric(12,2);
  loan_result jsonb;
  answer jsonb;
begin
  if auth.uid() is null or p_request_id is null then
    raise exception 'Verified identity and request ID are required';
  end if;
  month_start := date_trunc('month', p_settlement_month)::date;
  if p_settlement_month is null or p_settlement_month <> month_start then
    raise exception 'Select a valid settlement month';
  end if;
  if p_carry_expenses is null or p_carry_loan is null
     or p_expected_expense_amount is null or p_expected_expense_amount < 0
     or round(p_expected_expense_amount, 2) <> p_expected_expense_amount
     or p_loan_amount is null or p_loan_amount < 0 or round(p_loan_amount, 2) <> p_loan_amount then
    raise exception 'Settlement amounts and carry-forward choices are required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('payment-tally:' || p_shop_id || ':' || p_staff_id || ':' || month_start, 0));
  select * into prior from public.payment_tally_settlements where request_id = p_request_id;
  if found then
    if prior.actor_id <> auth.uid() or prior.shop_id <> p_shop_id or prior.staff_id <> p_staff_id
       or prior.settlement_month <> month_start or prior.carry_expenses <> p_carry_expenses
       or prior.carry_loan <> p_carry_loan then
      raise exception 'Request ID is already used by another settlement';
    end if;
    return prior.response;
  end if;
  if exists (select 1 from public.payment_tally_settlements where shop_id=p_shop_id and staff_id=p_staff_id and settlement_month=month_start) then
    raise exception 'This staff member is already settled for the selected month';
  end if;

  select * into person from public.staff_members where id=p_staff_id and shop_id=p_shop_id for update;
  if not found then raise exception 'Staff member not found in this branch'; end if;
  if not coalesce(public.is_admin() or (public.get_auth_user_role()='MANAGER' and p_shop_id=public.current_authorized_shop_id()), false) then
    raise exception 'Not authorized to settle this branch';
  end if;

  select coalesce(sum(amount),0)::numeric(12,2) into actual_expenses
  from public.staff_expenses
  where shop_id=p_shop_id and staff_id=p_staff_id::text
    and ((deferred_to_month is null and expense_date >= month_start and expense_date < (month_start + interval '1 month')::date)
      or deferred_to_month=month_start);
  if actual_expenses <> p_expected_expense_amount then
    raise exception using errcode='40001', message='Expenses changed. Reload the month before confirming settlement.';
  end if;

  next_month := (month_start + interval '1 month')::date;
  if p_carry_expenses then
    update public.staff_expenses set deferred_to_month=next_month, updated_at=now()
    where shop_id=p_shop_id and staff_id=p_staff_id::text
      and ((deferred_to_month is null and expense_date >= month_start and expense_date < next_month)
        or deferred_to_month=month_start);
  end if;

  if not p_carry_loan and p_loan_amount > 0 then
    loan_result := public.record_staff_credit(
      p_request_id, p_staff_id, p_shop_id, 'settle', p_loan_amount, p_expected_credit_revision,
      jsonb_build_object('notes','Settled through Payment Tally for ' || to_char(month_start,'FMMonth YYYY'),'paymentMode','salary_deduction')
    );
  elsif p_expected_credit_revision <> person.credit_revision then
    raise exception using errcode='40001', message='Staff credit changed. Reload before confirming settlement.';
  end if;

  answer := jsonb_build_object(
    'request_id',p_request_id,'shop_id',p_shop_id,'staff_id',p_staff_id,
    'settlement_month',month_start,'carry_expenses',p_carry_expenses,'carry_loan',p_carry_loan,
    'expense_amount',actual_expenses,'loan_amount',case when p_carry_loan then 0 else p_loan_amount end,
    'next_month',next_month,'settled_at',now(),'staff',loan_result
  );
  insert into public.payment_tally_settlements(request_id,shop_id,staff_id,settlement_month,actor_id,carry_expenses,carry_loan,expense_amount,loan_amount,response)
  values(p_request_id,p_shop_id,p_staff_id,month_start,auth.uid(),p_carry_expenses,p_carry_loan,actual_expenses,case when p_carry_loan then 0 else p_loan_amount end,answer);
  return answer;
end $$;

revoke all on function public.settle_payment_tally_month(uuid,bigint,uuid,date,boolean,boolean,numeric,numeric,bigint) from public,anon;
grant execute on function public.settle_payment_tally_month(uuid,bigint,uuid,date,boolean,boolean,numeric,numeric,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
