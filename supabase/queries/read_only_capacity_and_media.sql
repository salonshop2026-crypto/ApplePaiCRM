-- Read-only production capacity and media inventory. Run in Supabase SQL Editor.
-- This does not change rows or Storage objects.

select pg_size_pretty(pg_database_size(current_database())) as database_size;

select n.nspname as schema_name, c.relname as table_name,
       pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       pg_total_relation_size(c.oid) as total_bytes
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and n.nspname in ('public', 'salon_v2')
order by pg_total_relation_size(c.oid) desc;

select bucket_id, count(*) as object_count,
       coalesce(sum(case when (metadata ->> 'size') ~ '^[0-9]+$' then (metadata ->> 'size')::bigint else 0 end), 0) as stored_bytes
from storage.objects
group by bucket_id
order by stored_bytes desc;

select table_schema, table_name, column_name, data_type
from information_schema.columns
where table_schema in ('public', 'salon_v2')
  and (data_type = 'bytea' or column_name ~* '(image|photo|logo|avatar|banner|media|document|file)')
order by table_schema, table_name, column_name;

-- Any INSERT or UPDATE policy here can still permit uploads through Supabase Storage.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and cmd in ('ALL', 'INSERT', 'UPDATE')
order by policyname;
