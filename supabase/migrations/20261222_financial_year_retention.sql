-- Financial-year retention (Asia/Kolkata). The job cannot purge a year until
-- an administrator has downloaded and acknowledged a complete raw snapshot.
begin;

create table if not exists public.financial_year_backup_receipts (
  fiscal_year_start integer primary key check (fiscal_year_start between 2020 and 2200),
  downloaded_by uuid not null references auth.users(id),
  sha256_hex text not null check (sha256_hex ~ '^[0-9a-f]{64}$'),
  snapshot_at timestamptz not null,
  downloaded_at timestamptz not null default now()
);
alter table public.financial_year_backup_receipts enable row level security;
revoke all on public.financial_year_backup_receipts from public, anon, authenticated;

create table if not exists public.financial_year_retention_runs (
  fiscal_year_start integer primary key,
  run_at timestamptz not null default now(),
  snapshot_at timestamptz not null,
  deleted_counts jsonb not null default '{}'::jsonb
);
alter table public.financial_year_retention_runs enable row level security;
revoke all on public.financial_year_retention_runs from public, anon, authenticated;

-- Retention deletes are mirrored explicitly below. Do not enqueue full JSON
-- copies of every deleted legacy row, which would defeat the storage cleanup.
create or replace function salon_v2.capture_legacy_public_change()
returns trigger language plpgsql security definer
set search_path = pg_catalog, salon_v2, pg_temp as $$
declare
  old_record jsonb;
  new_record jsonb;
begin
  if session_user in ('postgres','supabase_admin')
     and current_setting('app.financial_year_retention',true) = 'on' then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  old_record := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  new_record := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  begin
    insert into salon_v2.legacy_change_queue(
      source_table_name,source_operation_code,source_record_id,old_record_json,new_record_json
    ) values(tg_table_name,tg_op,coalesce(new_record->>'id',old_record->>'id'),old_record,new_record);
  exception when others then
    raise warning 'Step 3 change capture failed for %.% %: %',tg_table_schema,tg_table_name,tg_op,sqlerrm;
  end;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

-- One archive covers every branch and both the live public tables and the
-- parallel salon_v2 copy. Only the owner/admin can request this sensitive data.
create or replace function public.export_financial_year_backup(p_fiscal_year_start integer)
returns jsonb language plpgsql security definer
set search_path = public, salon_v2, pg_temp as $$
declare
  spec record;
  rows_json jsonb;
  archive jsonb := '{}'::jsonb;
  from_day date := make_date(p_fiscal_year_start, 4, 1);
  until_day date := make_date(p_fiscal_year_start + 1, 4, 1);
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an administrator can export the complete financial-year backup';
  end if;
  if p_fiscal_year_start < 2020 or p_fiscal_year_start > 2200 then
    raise exception 'Invalid financial year';
  end if;
  for spec in
    select * from (values
      ('public','appointments','t.appointment_date'),
      ('public','tally_items','t.entry_date'),
      ('public','store_orders','(t.created_at at time zone ''Asia/Kolkata'')::date'),
      ('public','store_order_items',null),
      ('public','purchases','t.purchase_date'),
      ('public','expenses','t.expense_date'),
      ('public','operational_expenses','t.expense_date'),
      ('public','staff_expenses','t.expense_date'),
      ('public','staff_attendance','t.date'),
      ('public','payment_tally_settlements','t.settlement_month'),
      ('public','customer_balance_settlements','(t.created_at at time zone ''Asia/Kolkata'')::date'),
      ('public','appointment_payment_requests','(t.created_at at time zone ''Asia/Kolkata'')::date'),
      ('public','appointment_payment_reconciliations','(t.reviewed_at at time zone ''Asia/Kolkata'')::date'),
      ('public','appointment_material_entries',null),
      ('public','inventory_stock_ledger','(t.created_at at time zone ''Asia/Kolkata'')::date'),
      ('salon_v2','appointments','(t.appointment_start_at at time zone ''Asia/Kolkata'')::date'),
      ('salon_v2','appointment_services',null),
      ('salon_v2','appointment_payments',null),
      ('salon_v2','appointment_materials',null),
      ('salon_v2','store_orders','(t.created_at at time zone ''Asia/Kolkata'')::date'),
      ('salon_v2','store_order_items',null),
      ('salon_v2','store_order_payments',null),
      ('salon_v2','purchase_orders','t.purchase_date'),
      ('salon_v2','purchase_order_items',null),
      ('salon_v2','purchase_payments',null),
      ('salon_v2','expenses','t.expense_date'),
      ('salon_v2','expense_receipts',null),
      ('salon_v2','staff_credit_transactions','(t.occurred_at at time zone ''Asia/Kolkata'')::date'),
      ('salon_v2','staff_settlements','t.settlement_month'),
      ('salon_v2','staff_attendance','t.attendance_date'),
      ('salon_v2','inventory_movements','(t.occurred_at at time zone ''Asia/Kolkata'')::date'),
      ('salon_v2','inventory_allocations',null),
      ('salon_v2','inventory_transfers',null),
      ('salon_v2','inventory_transfer_items',null),
      ('salon_v2','legacy_change_queue','(t.captured_at at time zone ''Asia/Kolkata'')::date')
    ) as tables(schema_name, table_name, date_expression)
  loop
    if to_regclass(format('%I.%I', spec.schema_name, spec.table_name)) is null then
      raise exception 'Backup table %.% is missing', spec.schema_name, spec.table_name;
    end if;
    -- Child and state tables have no independent fiscal date. Include all of
    -- them so references and current balances are never lost from the archive.
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from %I.%I t %s',
      spec.schema_name, spec.table_name,
      case when spec.date_expression is null then '' else format('where %s >= $1 and %s < $2',spec.date_expression,spec.date_expression) end
    ) into rows_json using from_day, until_day;
    archive := archive || jsonb_build_object(spec.schema_name || '.' || spec.table_name, rows_json);
  end loop;
  return jsonb_build_object('fiscalYearStart',p_fiscal_year_start,
    'periodStart',from_day,'periodEndExclusive',until_day,
    'generatedAt',now(),'tables',archive);
end $$;
revoke all on function public.export_financial_year_backup(integer) from public, anon;
grant execute on function public.export_financial_year_backup(integer) to authenticated;

-- A manager receives only the branch assigned by their verified CRM session.
-- This is a complete raw branch export; it does not rely on the calendar-year
-- PDF/CSV report filters.
create or replace function public.export_branch_financial_year_backup(
  p_fiscal_year_start integer, p_shop_id bigint
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  spec record;
  rows_json jsonb;
  archive jsonb := '{}'::jsonb;
  from_day date := make_date(p_fiscal_year_start,4,1);
  until_day date := make_date(p_fiscal_year_start+1,4,1);
begin
  if auth.uid() is null or p_shop_id is null or
    not (public.is_admin() or (public.get_auth_user_role()='MANAGER' and p_shop_id=public.current_authorized_shop_id())) then
    raise exception 'You may export only your authorized branch';
  end if;
  if p_fiscal_year_start < 2020 or p_fiscal_year_start > 2200 then
    raise exception 'Invalid financial year';
  end if;
  for spec in
    select * from (values
      ('appointments','t.shop_id=$1 and t.appointment_date >= $2 and t.appointment_date < $3'),
      ('tally_items','t.shop_id=$1 and t.entry_date >= $2 and t.entry_date < $3'),
      ('store_orders','t.shop_id=$1 and (t.created_at at time zone ''Asia/Kolkata'')::date >= $2 and (t.created_at at time zone ''Asia/Kolkata'')::date < $3'),
      ('store_order_items','exists(select 1 from public.store_orders o where o.id=t.order_id and o.shop_id=$1 and (o.created_at at time zone ''Asia/Kolkata'')::date >= $2 and (o.created_at at time zone ''Asia/Kolkata'')::date < $3)'),
      ('purchases','t.shop_id=$1 and t.purchase_date >= $2 and t.purchase_date < $3'),
      ('expenses','t.shop_id=$1 and t.expense_date >= $2 and t.expense_date < $3'),
      ('operational_expenses','t.shop_id=$1 and t.expense_date >= $2 and t.expense_date < $3'),
      ('staff_expenses','t.shop_id=$1 and t.expense_date >= $2 and t.expense_date < $3'),
      ('staff_attendance','t.shop_id=$1 and t.date >= $2 and t.date < $3'),
      ('payment_tally_settlements','t.shop_id=$1 and t.settlement_month >= $2 and t.settlement_month < $3'),
      ('customer_balance_settlements','t.shop_id=$1 and (t.created_at at time zone ''Asia/Kolkata'')::date >= $2 and (t.created_at at time zone ''Asia/Kolkata'')::date < $3'),
      ('appointment_payment_requests','t.shop_id=$1 and (t.created_at at time zone ''Asia/Kolkata'')::date >= $2 and (t.created_at at time zone ''Asia/Kolkata'')::date < $3'),
      ('appointment_payment_reconciliations','exists(select 1 from public.appointments a where a.id=t.appointment_id and a.shop_id=$1 and a.appointment_date >= $2 and a.appointment_date < $3)'),
      ('appointment_material_entries','exists(select 1 from public.appointments a where a.id=t.appointment_id and a.shop_id=$1 and a.appointment_date >= $2 and a.appointment_date < $3)'),
      ('inventory_stock_ledger','t.shop_id=$1 and (t.created_at at time zone ''Asia/Kolkata'')::date >= $2 and (t.created_at at time zone ''Asia/Kolkata'')::date < $3')
    ) as tables(table_name,where_clause)
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) from public.%I t where %s',
      spec.table_name,spec.where_clause)
    into rows_json using p_shop_id,from_day,until_day;
    archive := archive || jsonb_build_object(spec.table_name,rows_json);
  end loop;
  return jsonb_build_object('shopId',p_shop_id,'fiscalYearStart',p_fiscal_year_start,
    'periodStart',from_day,'periodEndExclusive',until_day,'generatedAt',now(),'tables',archive);
end $$;
revoke all on function public.export_branch_financial_year_backup(integer,bigint) from public, anon;
grant execute on function public.export_branch_financial_year_backup(integer,bigint) to authenticated;

create or replace function public.acknowledge_financial_year_backup(
  p_fiscal_year_start integer, p_sha256_hex text, p_snapshot_at timestamptz
) returns void language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an administrator may acknowledge the complete backup';
  end if;
  if p_sha256_hex !~ '^[0-9a-f]{64}$' then
    raise exception 'A SHA-256 checksum of the downloaded archive is required';
  end if;
  if p_snapshot_at is null or p_snapshot_at > now() or p_snapshot_at < now() - interval '30 minutes' then
    raise exception 'Download a fresh financial-year backup before confirming';
  end if;
  insert into public.financial_year_backup_receipts(fiscal_year_start,downloaded_by,sha256_hex,snapshot_at)
  values(p_fiscal_year_start,auth.uid(),p_sha256_hex,p_snapshot_at)
  on conflict(fiscal_year_start) do update set
    downloaded_by=excluded.downloaded_by,sha256_hex=excluded.sha256_hex,
    snapshot_at=excluded.snapshot_at,downloaded_at=now();
end $$;
revoke all on function public.acknowledge_financial_year_backup(integer,text,timestamptz) from public, anon;
grant execute on function public.acknowledge_financial_year_backup(integer,text,timestamptz) to authenticated;

-- This privileged routine is callable only by the scheduler/database owner.
-- It starts on 31 March at 23:40 IST, after an admin archive receipt.
-- A newer confirmed backup permits a catch-up run for later records.
-- Open debts and bookings, stock balances, customers, services and accounts stay.
create or replace function public.run_financial_year_retention()
returns jsonb language plpgsql security definer
set search_path = public, salon_v2, pg_temp as $$
declare
  local_now timestamp := timezone('Asia/Kolkata',now());
  fy integer := extract(year from timezone('Asia/Kolkata',now()))::integer - 1;
  from_day date;
  until_day date;
  backup_cutoff timestamptz;
  count_rows integer;
  totals jsonb := '{}'::jsonb;
begin
  if session_user not in ('postgres','supabase_admin') then
    raise exception 'The retention job is scheduler-only';
  end if;
  if not ((extract(month from local_now)=3 and extract(day from local_now)=31 and local_now::time >= time '23:40')
      or extract(month from local_now) between 4 and 12) then
    return jsonb_build_object('status','outside_window');
  end if;
  select snapshot_at into backup_cutoff from public.financial_year_backup_receipts where fiscal_year_start=fy;
  if backup_cutoff is null then
    return jsonb_build_object('status','backup_required','fiscalYearStart',fy);
  end if;
  if exists(select 1 from public.financial_year_retention_runs
    where fiscal_year_start=fy and snapshot_at >= backup_cutoff) then
    return jsonb_build_object('status','already_processed_backup','fiscalYearStart',fy);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('financial-year-retention:' || fy,0));
  from_day := make_date(fy,4,1);
  until_day := make_date(fy+1,4,1);
  perform set_config('app.financial_year_retention','on',true);

  -- Remove only finished, fully paid appointments and their dependent records.
  create temporary table fy_appointments on commit drop as
    select a.id from public.appointments a
    where a.appointment_date >= from_day and a.appointment_date < until_day
      and a.updated_at <= backup_cutoff
      and a.status='completed' and a.payment_status='completed'
      and a.paid_amount >= a.total and not a.payment_reconciliation_required
      and not exists(select 1 from public.tally_items t where t.appointment_id=a.id
        and (t.payment_status<>'completed' or t.updated_at > backup_cutoff
          or exists(select 1 from public.customer_balance_settlements s
            where s.source_tally_id=t.id or s.receipt_id=t.id)))
      and not exists(select 1 from public.appointment_payment_requests r
        where r.appointment_id=a.id and r.created_at > backup_cutoff)
      and not exists(select 1 from public.appointment_payment_reconciliations r
        where r.appointment_id=a.id and r.reviewed_at > backup_cutoff);
  delete from public.appointment_payment_requests t using fy_appointments a where t.appointment_id=a.id;
  delete from public.appointment_payment_reconciliations t using fy_appointments a where t.appointment_id=a.id;
  delete from public.appointment_material_entries t using fy_appointments a where t.appointment_id=a.id;
  delete from public.tally_items t using fy_appointments a
    where t.appointment_id=a.id and not exists(
      select 1 from public.customer_balance_settlements s where s.source_tally_id=t.id or s.receipt_id=t.id);
  -- A settlement-linked receipt keeps the parent appointment for traceability.
  delete from public.appointments a using fy_appointments old
    where a.id=old.id and not exists(select 1 from public.tally_items t where t.appointment_id=a.id);
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('appointments',count_rows);

  delete from public.tally_items t where t.entry_date >= from_day and t.entry_date < until_day
    and t.updated_at <= backup_cutoff
    and t.appointment_id is null and t.payment_status='completed'
    and not exists(select 1 from public.customer_balance_settlements s where s.source_tally_id=t.id or s.receipt_id=t.id);
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('standalone_transactions',count_rows);

  delete from public.store_orders o where (o.created_at at time zone 'Asia/Kolkata')::date >= from_day
    and (o.created_at at time zone 'Asia/Kolkata')::date < until_day
    and o.updated_at <= backup_cutoff
    and o.order_status='completed' and o.payment_status='completed';
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('store_orders',count_rows);

  delete from public.purchases p where p.purchase_date >= from_day and p.purchase_date < until_day
    and p.updated_at <= backup_cutoff
    and p.payment_status='Paid' and p.balance_amount=0;
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('purchases',count_rows);

  delete from public.operational_expenses e where e.expense_date >= from_day and e.expense_date < until_day
    and e.updated_at <= backup_cutoff
    and e.payment_status='paid';
  delete from public.expenses e where e.expense_date >= from_day and e.expense_date < until_day
    and e.created_at <= backup_cutoff;
  -- Daily staff expenses can be carried into later months. Only remove an old
  -- expense once its final month has an explicit non-carried settlement.
  delete from public.staff_expenses e
    where e.expense_date >= from_day and e.expense_date < until_day
      and e.updated_at <= backup_cutoff
      and exists(select 1 from public.payment_tally_settlements s
        where s.shop_id=e.shop_id and s.staff_id::text=e.staff_id
          and s.settlement_month=coalesce(e.deferred_to_month,date_trunc('month',e.expense_date)::date)
          and not s.carry_expenses);
  delete from public.staff_attendance a where a.date >= from_day and a.date < until_day
    and a.updated_at <= backup_cutoff;

  -- The parallel schema also holds transaction copies; purge only settled
  -- records there. Never touch inventory balances, open allocations or loans.
  create temporary table fy_v2_appointments on commit drop as
    select a.id from salon_v2.appointments a
    where (a.appointment_start_at at time zone 'Asia/Kolkata')::date >= from_day
      and (a.appointment_start_at at time zone 'Asia/Kolkata')::date < until_day
      and a.updated_at <= backup_cutoff
      and a.status_code='completed' and a.payment_status_code='paid' and a.balance_amount=0
      and not exists(select 1 from salon_v2.appointment_payments p
        where p.appointment_id=a.id and (p.payment_status_code='pending' or p.created_at > backup_cutoff));
  delete from salon_v2.appointment_payments p using fy_v2_appointments a where p.appointment_id=a.id;
  delete from salon_v2.appointments a using fy_v2_appointments old where a.id=old.id;
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('v2_appointments',count_rows);

  create temporary table fy_v2_orders on commit drop as
    select o.id from salon_v2.store_orders o
    where (o.created_at at time zone 'Asia/Kolkata')::date >= from_day
      and (o.created_at at time zone 'Asia/Kolkata')::date < until_day
      and o.updated_at <= backup_cutoff
      and o.order_status_code='completed' and o.payment_status_code='paid' and o.balance_amount=0
      and not exists(select 1 from salon_v2.store_order_payments p
        where p.store_order_id=o.id and (p.payment_status_code='pending' or p.created_at > backup_cutoff));
  delete from salon_v2.store_order_payments p using fy_v2_orders o where p.store_order_id=o.id;
  delete from salon_v2.store_orders o using fy_v2_orders old where o.id=old.id;
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('v2_store_orders',count_rows);

  create temporary table fy_v2_purchases on commit drop as
    select p.id from salon_v2.purchase_orders p
    where p.purchase_date >= from_day and p.purchase_date < until_day
      and p.updated_at <= backup_cutoff
      and p.status_code='received' and p.payment_status_code='paid' and p.balance_amount=0
      and not exists(select 1 from salon_v2.purchase_payments pay
        where pay.purchase_order_id=p.id and pay.created_at > backup_cutoff);
  delete from salon_v2.purchase_payments pay using fy_v2_purchases p where pay.purchase_order_id=p.id;
  delete from salon_v2.purchase_orders p using fy_v2_purchases old where p.id=old.id;
  get diagnostics count_rows = row_count;
  totals := totals || jsonb_build_object('v2_purchases',count_rows);

  delete from salon_v2.expenses e where e.expense_date >= from_day and e.expense_date < until_day
    and e.updated_at <= backup_cutoff
    and e.payment_status_code='paid'
    and not exists(select 1 from salon_v2.staff_credit_transactions c where c.related_expense_id=e.id);
  delete from salon_v2.staff_attendance a where a.attendance_date >= from_day and a.attendance_date < until_day
    and a.updated_at <= backup_cutoff;
  delete from salon_v2.staff_settlements s where s.settlement_month >= from_day
    and s.settlement_month < until_day and s.status_code='paid' and s.updated_at <= backup_cutoff;

  -- Change capture stores entire old/new rows. Processed entries have already
  -- been consumed and must not retain a second copy of the deleted year.
  delete from salon_v2.legacy_change_queue q
    where (q.captured_at at time zone 'Asia/Kolkata')::date >= from_day
      and (q.captured_at at time zone 'Asia/Kolkata')::date < until_day
      and q.processing_status_code in ('processed','ignored');

  insert into public.financial_year_retention_runs(fiscal_year_start,snapshot_at,deleted_counts)
  values(fy,backup_cutoff,totals)
  on conflict(fiscal_year_start) do update set
    run_at=now(),snapshot_at=excluded.snapshot_at,
    deleted_counts=public.financial_year_retention_runs.deleted_counts || excluded.deleted_counts;
  return jsonb_build_object('status','completed','fiscalYearStart',fy,'deleted',totals);
end $$;
revoke all on function public.run_financial_year_retention() from public, anon, authenticated;

notify pgrst,'reload schema';
commit;

-- Supabase Cron uses UTC. 18:10 UTC is 23:40 Asia/Kolkata.
-- Daily calls after year-end are cheap no-ops unless a newer backup was saved.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('gspirit-financial-year-retention','10 18 * * *',
  'select public.run_financial_year_retention()');
