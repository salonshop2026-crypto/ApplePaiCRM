-- Local preparation only: validate in staging before coordinated rollout.
begin;
alter table public.staff_members add column if not exists credit_revision bigint not null default 0;
create table if not exists public.staff_credit_requests (
  request_id uuid primary key, staff_id uuid not null references public.staff_members(id),
  shop_id bigint not null, actor_id uuid not null, payload jsonb not null,
  response jsonb not null, created_at timestamptz not null default now()
);
alter table public.staff_credit_requests enable row level security;
revoke all on public.staff_credit_requests from public,anon,authenticated;
create or replace function public.guard_staff_credit_fields() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op='DELETE' then
    if coalesce(old.credits,0)<>0 or coalesce(old.credit_history,'[]'::jsonb)<>'[]'::jsonb then raise exception 'Archive staff with a balance or credit history instead of deleting financial evidence';end if;
    return old;
  end if;
  -- Financial writes are performed by the owner-executed RPC, never client DML.
  if current_user not in (select pg_get_userbyid(relowner) from pg_class where oid='public.staff_members'::regclass) then
    if tg_op='INSERT' then
      if coalesce(new.credits,0)<>0 or coalesce(new.credit_history,'[]'::jsonb)<>'[]'::jsonb or new.credit_revision<>0 then raise exception 'Use the staff credit operation';end if;
    elsif new.credits is distinct from old.credits or new.credit_history is distinct from old.credit_history or new.credit_revision is distinct from old.credit_revision then raise exception 'Use the staff credit operation';end if;
  end if;
  return new;
end $$;
drop trigger if exists staff_credit_fields_guard on public.staff_members;
create trigger staff_credit_fields_guard before insert or update or delete on public.staff_members for each row execute function public.guard_staff_credit_fields();
create or replace function public.record_staff_credit(p_request_id uuid,p_staff_id uuid,p_shop_id bigint,p_action text,p_amount numeric,p_expected_revision bigint,p_details jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare person public.staff_members%rowtype; prior public.staff_credit_requests%rowtype;
  body jsonb; answer jsonb; balance numeric; amount numeric; transaction jsonb; mode text; event_date timestamptz;
begin
  if auth.uid() is null or p_request_id is null or p_expected_revision is null then raise exception 'Verified identity and request revision are required';end if;
  if p_action is null or p_action not in ('grant','settle','remove') or p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<0 or round(p_amount,2)<>p_amount or (p_action<>'remove' and p_amount<=0) or (p_action='remove' and p_amount<>0) then raise exception 'Invalid staff credit action or amount';end if;
  select * into person from public.staff_members where id=p_staff_id and shop_id=p_shop_id for update;
  if not found then raise exception 'Staff member not found in this branch';end if;
  if not coalesce(public.is_admin() or (public.get_auth_user_role()='MANAGER' and person.shop_id=public.current_authorized_shop_id() and person.staff_type='REGULAR_STAFF'),false) then raise exception 'Not authorized for this staff credit';end if;
  if p_action='remove' and not public.is_admin() then raise exception 'Only an administrator may waive staff credit';end if;
  body:=jsonb_build_object('staff',p_staff_id,'shop',p_shop_id,'action',p_action,'amount',p_amount,'revision',p_expected_revision,'details',p_details);
  perform pg_advisory_xact_lock(hashtextextended('staff-credit-request:'||p_request_id::text,0));
  select * into prior from public.staff_credit_requests where request_id=p_request_id;
  if found then
    if prior.actor_id<>auth.uid() or prior.payload<>body then raise exception 'Request ID is already used by another action';end if;
    -- The request's audit response is retained, but the UI receives today's row
    -- so retrying an older acknowledged action cannot roll back its display.
    return to_jsonb(person)-array['aadhaar_number','aadhaar_doc_url','pan_number','pan_doc_url','private_doc_url'];
  end if;
  if person.credit_revision<>p_expected_revision then raise exception using errcode='40001',message='Staff credit changed. Reload the balance before submitting another action.';end if;
  balance:=coalesce(person.credits,0);
  if balance<0 or balance::text in ('NaN','Infinity','-Infinity') or round(balance,2)<>balance or jsonb_typeof(coalesce(person.credit_history,'[]'::jsonb))<>'array' then raise exception 'Review the historical staff credit balance and history first';end if;
  amount:=case when p_action='remove' then balance else p_amount end;
  if p_action<>'grant' and (amount<=0 or amount>balance) then raise exception 'Repayment cannot exceed the outstanding balance';end if;
  if p_action='remove' and nullif(trim(p_details->>'reason'),'') is null then raise exception 'A waiver reason is required';end if;
  mode:=coalesce(p_details->>'paymentMode',case when p_action='settle' then 'salary_deduction' else 'cash' end);
  if mode not in ('cash','salary_deduction','upi','bank_transfer','other') then raise exception 'Invalid payment mode';end if;
  event_date:=coalesce((p_details->>'date')::timestamptz,now());
  balance:=case when p_action='grant' then balance+amount else balance-amount end;
  transaction:=jsonb_build_object('id',p_request_id,'type',p_action,'amount',amount,'balanceAfter',balance,'date',event_date,'notes',coalesce(p_details->>'reason',p_details->>'notes',''),'paymentMode',mode,'recordedBy',auth.uid());
  update public.staff_members set credits=balance,credit_history=jsonb_build_array(transaction)||coalesce(credit_history,'[]'::jsonb),credit_revision=credit_revision+1,updated_at=now() where id=person.id returning * into person;
  answer:=to_jsonb(person)-array['aadhaar_number','aadhaar_doc_url','pan_number','pan_doc_url','private_doc_url'];
  insert into public.staff_credit_requests(request_id,staff_id,shop_id,actor_id,payload,response) values(p_request_id,person.id,person.shop_id,auth.uid(),body,answer);
  return answer;
end $$;
revoke all on function public.record_staff_credit(uuid,uuid,bigint,text,numeric,bigint,jsonb) from public,anon;
grant execute on function public.record_staff_credit(uuid,uuid,bigint,text,numeric,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
