-- Admin-authored notification audiences for public customers, managers, and staff.
begin;

alter table public.public_notifications
  add column if not exists audiences text[] not null default array['public']::text[];

alter table public.public_notifications
  drop constraint if exists public_notifications_audiences_check;
alter table public.public_notifications
  add constraint public_notifications_audiences_check check (
    cardinality(audiences) between 1 and 3
    and audiences <@ array['public','manager','staff']::text[]
  );

create index if not exists public_notifications_audiences_gin_idx
  on public.public_notifications using gin(audiences);

drop policy if exists public_notifications_public_read on public.public_notifications;
create policy public_notifications_public_read on public.public_notifications
for select to anon, authenticated using (
  case public.get_auth_user_role()
    when 'ADMIN' then true
    when 'MANAGER' then 'manager'=any(audiences)
    when 'STAFF' then 'staff'=any(audiences)
    else 'public'=any(audiences)
  end
);

drop policy if exists public_notifications_admin_all on public.public_notifications;
create policy public_notifications_admin_all on public.public_notifications
for all to authenticated using (public.is_admin()) with check (public.is_admin());

notify pgrst,'reload schema';
commit;
