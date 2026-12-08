-- Enforce one customer record per email across every branch in a single-owner
-- project and expose a scoped availability check for public customer signup.
-- Existing duplicate rows are preserved; new or changed emails are protected.
begin;

create or replace function public.customer_signup_email_available(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when nullif(lower(btrim(p_email)), '') is null then false
    else not exists (
      select 1
      from public.customers customer
      where lower(btrim(customer.email)) = lower(btrim(p_email))
    )
  end;
$$;

create or replace function public.enforce_unique_customer_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_email text := nullif(lower(btrim(new.email)), '');
begin
  new.email := normalized_email;
  if normalized_email is null then
    return new;
  end if;

  -- Allow unrelated updates to historical duplicate rows. Assigning or
  -- changing an email always passes through the uniqueness check below.
  if tg_op = 'UPDATE'
    and nullif(lower(btrim(old.email)), '') is not distinct from normalized_email then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(normalized_email, 0));
  if exists (
    select 1
    from public.customers customer
    where lower(btrim(customer.email)) = normalized_email
      and customer.id is distinct from new.id
  ) then
    raise exception using
      errcode = '23505',
      constraint = 'customers_email_normalized_unique',
      message = 'A customer with this email address already exists. Please use a different email address.';
  end if;

  return new;
end;
$$;

drop trigger if exists customers_unique_email_guard on public.customers;
create trigger customers_unique_email_guard
before insert or update of email on public.customers
for each row execute function public.enforce_unique_customer_email();

revoke all on function public.customer_signup_email_available(text) from public;
grant execute on function public.customer_signup_email_available(text) to anon, authenticated;
revoke all on function public.enforce_unique_customer_email() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
