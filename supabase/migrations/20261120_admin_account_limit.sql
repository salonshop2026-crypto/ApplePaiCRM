-- The main shop may have up to three active administrator accounts.
do $$ begin
  if (select count(*) from public.profiles where role = 'ADMIN' and is_active = true) > 3 then
    raise exception 'Reconcile active admin accounts before applying the three-admin limit';
  end if;
end $$;

create or replace function public.enforce_admin_account_limit()
returns trigger language plpgsql as $$
declare becoming_admin boolean;
begin
  if tg_op = 'INSERT' then
    becoming_admin := new.role = 'ADMIN' and new.is_active = true;
  else
    becoming_admin := new.role = 'ADMIN' and new.is_active = true and
      (old.role is distinct from 'ADMIN' or old.is_active is distinct from true);
  end if;
  if becoming_admin then
    perform pg_advisory_xact_lock(20261120, 3);
    if (select count(*) from public.profiles where role = 'ADMIN' and is_active = true) >= 3 then
      raise exception 'At most three active admin accounts are allowed';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_admin_account_limit on public.profiles;
create trigger profiles_admin_account_limit
before insert or update of role, is_active on public.profiles
for each row execute function public.enforce_admin_account_limit();
