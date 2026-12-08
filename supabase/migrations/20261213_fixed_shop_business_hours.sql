begin;

alter table public.shops
  alter column opening_hours set default '09:00 - 00:00';

update public.shops
set opening_hours = '09:00 - 00:00'
where opening_hours is distinct from '09:00 - 00:00';

alter table public.shops
  drop constraint if exists shops_fixed_business_hours_check;

alter table public.shops
  add constraint shops_fixed_business_hours_check
  check (opening_hours = '09:00 - 00:00');

comment on column public.shops.opening_hours is
  'Fixed branch business hours in 24-hour format: 09:00 AM to 12:00 AM midnight.';

notify pgrst, 'reload schema';
commit;
