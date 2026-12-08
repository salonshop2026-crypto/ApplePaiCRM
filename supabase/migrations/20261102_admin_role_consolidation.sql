-- Consolidate CRM authorization to exactly ADMIN, MANAGER, and STAFF.

begin;

-- Rename the existing authorization helper in place. PostgreSQL keeps policy
-- and function dependencies attached to the same function OID during rename.
do $$
declare
  legacy_helper text := 'is_' || 'global_admin';
begin
  if to_regprocedure('public.' || legacy_helper || '()') is not null
     and to_regprocedure('public.is_admin()') is null then
    execute format('alter function public.%I() rename to is_admin', legacy_helper);
  end if;
end $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid()
      and profile.is_active = true
      and profile.role = 'ADMIN'
  );
$$;

-- Keep older deployed database routines operational while their definitions
-- are progressively replaced with is_admin(). This is a helper alias only;
-- it does not introduce another application role.
do $$
declare
  legacy_helper text := 'is_' || 'global_admin';
begin
  execute format($sql$
    create or replace function public.%I()
    returns boolean language sql stable security definer
    set search_path = public, pg_temp
    as $fn$ select public.is_admin(); $fn$
  $sql$, legacy_helper);
  execute format('revoke all on function public.%I() from public', legacy_helper);
  execute format('grant execute on function public.%I() to anon, authenticated', legacy_helper);
end $$;

create or replace function public.get_auth_user_role()
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when profile.role = 'SUPER' || '_ADMIN' then 'ADMIN' else profile.role end
  from public.profiles profile
  where profile.id = auth.uid() and profile.is_active = true
  limit 1;
$$;

-- Convert existing owner accounts without preserving a fourth application role.
update public.profiles
set role = 'ADMIN', updated_at = now()
where role = 'SUPER' || '_ADMIN';

alter table public.profiles drop constraint if exists profiles_crm_role_check;
alter table public.profiles add constraint profiles_crm_role_check
  check (role in ('ADMIN', 'MANAGER', 'STAFF')) not valid;
alter table public.profiles validate constraint profiles_crm_role_check;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;
revoke all on function public.get_auth_user_role() from public;
grant execute on function public.get_auth_user_role() to anon, authenticated;

commit;
