-- OPTIONAL SEPARATE MIGRATION: retire the SUPER_ADMIN role globally.
-- Do not execute together with the targeted account conversion. Review all
-- policies/functions/frontend compatibility and obtain explicit approval first.

begin;

-- Serialize role changes while the zero-row prerequisite and the replacement
-- constraint are checked. The lock is released automatically on commit/rollback.
lock table public.profiles in share row exclusive mode;

do $migration$
declare
  v_remaining integer;
begin
  select count(*) into v_remaining
    from public.profiles
   where role = 'SUPER_ADMIN';
  if v_remaining <> 0 then
    raise exception 'Cannot retire SUPER_ADMIN while % profiles still use it', v_remaining;
  end if;
end
$migration$;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('ADMIN', 'MANAGER', 'STAFF', 'CUSTOMER')) not valid;
alter table public.profiles validate constraint profiles_role_check;

commit;

-- Idempotency: once no row uses SUPER_ADMIN, rerunning this transaction safely
-- recreates and validates the same constraint.
--
-- Rollback strategy (separate, reviewed transaction): first restore the previous
-- role constraint including SUPER_ADMIN, then convert only the specifically
-- approved profile UUID back to SUPER_ADMIN. Never use an unscoped role update.

-- Verification:
select conname, pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'public.profiles'::regclass
   and conname = 'profiles_role_check';
