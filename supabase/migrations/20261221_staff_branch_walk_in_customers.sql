-- Offline bookings made by staff must retain their walk-in customer in the
-- same branch's customer list. Staff may create, but not edit or remove,
-- customer records for their own authenticated branch.
drop policy if exists staff_assigned_shop_create_customer on public.customers;
create policy staff_assigned_shop_create_customer
  on public.customers for insert to authenticated
  with check (
    public.get_auth_user_role() = 'STAFF'
    and shop_id = public.current_authorized_shop_id()
    and auth_user_id is null
  );

-- Restore branch walk-ins already booked before the client began saving them.
-- Match by phone inside the same branch, never across branches. The public
-- catalog branch is excluded because its older bookings have different flows.
with branch_walk_ins as (
  select distinct on (a.shop_id, regexp_replace(a.customer_phone, '[^0-9]', '', 'g'))
    a.shop_id,
    trim(a.customer_name) as name,
    regexp_replace(a.customer_phone, '[^0-9]', '', 'g') as phone
  from public.appointments a
  where a.customer_id is null
    and a.shop_id <> coalesce((select public_catalog_shop_id from public.app_settings where singleton = true), 1)
    and length(regexp_replace(coalesce(a.customer_phone, ''), '[^0-9]', '', 'g')) = 10
    and nullif(trim(a.customer_name), '') is not null
    and lower(trim(a.customer_name)) <> 'walk-in customer'
    and a.status <> 'cancelled'
  order by a.shop_id, regexp_replace(a.customer_phone, '[^0-9]', '', 'g'), a.created_at desc
)
insert into public.customers (shop_id, name, phone)
select w.shop_id, w.name, w.phone
from branch_walk_ins w
where not exists (
  select 1 from public.customers c
  where c.shop_id = w.shop_id
    and right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = w.phone
);

update public.appointments a
set customer_id = c.id
from public.customers c
where a.customer_id is null
  and a.shop_id = c.shop_id
  and a.shop_id <> coalesce((select public_catalog_shop_id from public.app_settings where singleton = true), 1)
  and length(regexp_replace(coalesce(a.customer_phone, ''), '[^0-9]', '', 'g')) = 10
  and right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = regexp_replace(a.customer_phone, '[^0-9]', '', 'g');
