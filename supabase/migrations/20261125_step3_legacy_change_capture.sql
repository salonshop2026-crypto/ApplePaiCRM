-- Step 3, phase 4: capture every legacy public-table change before application cutover.
-- The queue is append-only. It does not update/delete source rows or write to target business tables.
-- Trigger failures are swallowed deliberately so this safety mechanism cannot block production writes.

begin;

create table if not exists salon_v2.legacy_change_queue (
  id bigint generated always as identity primary key,
  source_schema_name text not null default 'public' check (source_schema_name = 'public'),
  source_table_name text not null,
  source_operation_code text not null check (source_operation_code in ('INSERT','UPDATE','DELETE')),
  source_record_id text,
  old_record_json jsonb,
  new_record_json jsonb,
  processing_status_code text not null default 'pending'
    check (processing_status_code in ('pending','processing','processed','ignored','failed')),
  processing_attempt_count integer not null default 0 check (processing_attempt_count >= 0),
  processing_error_message text,
  captured_at timestamptz not null default now(),
  processed_at timestamptz,
  check (old_record_json is not null or new_record_json is not null),
  check ((processing_status_code in ('processed','ignored') and processed_at is not null)
    or processing_status_code not in ('processed','ignored'))
);

create index if not exists legacy_change_queue_pending_idx
  on salon_v2.legacy_change_queue (processing_status_code, captured_at, id)
  where processing_status_code in ('pending','failed');
create index if not exists legacy_change_queue_source_idx
  on salon_v2.legacy_change_queue (source_table_name, source_record_id, captured_at desc);

alter table salon_v2.legacy_change_queue enable row level security;
alter table salon_v2.legacy_change_queue force row level security;
revoke all on salon_v2.legacy_change_queue from anon, authenticated;
grant all privileges on salon_v2.legacy_change_queue to service_role;
grant usage, select on sequence salon_v2.legacy_change_queue_id_seq to service_role;

create or replace function salon_v2.capture_legacy_public_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, salon_v2, pg_temp
as $$
declare
  old_record jsonb;
  new_record jsonb;
  record_id text;
begin
  old_record := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  new_record := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  record_id := coalesce(new_record ->> 'id', old_record ->> 'id');

  begin
    insert into salon_v2.legacy_change_queue (
      source_table_name,
      source_operation_code,
      source_record_id,
      old_record_json,
      new_record_json
    ) values (
      tg_table_name,
      tg_op,
      record_id,
      old_record,
      new_record
    );
  exception when others then
    -- Capturing must never make the legacy source-of-truth write fail.
    raise warning 'Step 3 change capture failed for %.% %: %', tg_table_schema, tg_table_name, tg_op, sqlerrm;
  end;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function salon_v2.capture_legacy_public_change() from public;
grant execute on function salon_v2.capture_legacy_public_change() to service_role;

do $block$
declare
  source_table_name text;
begin
  for source_table_name in
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_type = 'BASE TABLE'
    order by table_name
  loop
    execute format('drop trigger if exists step3_capture_legacy_change on public.%I', source_table_name);
    execute format(
      'create trigger step3_capture_legacy_change after insert or update or delete on public.%I for each row execute function salon_v2.capture_legacy_public_change()',
      source_table_name
    );
  end loop;
end
$block$;

commit;
