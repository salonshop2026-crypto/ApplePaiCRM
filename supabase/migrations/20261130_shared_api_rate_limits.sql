begin;

create table if not exists public.api_rate_limits (
  rate_limit_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default now()
);

alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.api_rate_limits to service_role;

create or replace function public.consume_api_rate_limit(
  p_rate_limit_key text,
  p_request_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_window_started_at timestamptz;
begin
  if p_rate_limit_key !~ '^[0-9a-f]{64}$'
     or p_request_limit < 1 or p_request_limit > 10000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate-limit parameters';
  end if;

  insert into public.api_rate_limits as current_limit (
    rate_limit_key,
    window_started_at,
    request_count,
    updated_at
  ) values (
    p_rate_limit_key,
    v_now,
    1,
    v_now
  )
  on conflict (rate_limit_key) do update set
    window_started_at = case
      when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds) then v_now
      else current_limit.window_started_at
    end,
    request_count = case
      when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds) then 1
      else current_limit.request_count + 1
    end,
    updated_at = v_now
  returning request_count, window_started_at into v_count, v_window_started_at;

  allowed := v_count <= p_request_limit;
  retry_after_seconds := case when allowed then 0 else greatest(
    1,
    ceil(extract(epoch from (v_window_started_at + make_interval(secs => p_window_seconds) - v_now)))::integer
  ) end;

  if random() < 0.01 then
    delete from public.api_rate_limits where updated_at < v_now - interval '2 days';
  end if;

  return next;
end;
$$;

revoke all on function public.consume_api_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, integer, integer) to service_role;

comment on table public.api_rate_limits is
  'Hashed, short-lived counters used by server-side APIs. No user identifiers are stored in plaintext.';

commit;
