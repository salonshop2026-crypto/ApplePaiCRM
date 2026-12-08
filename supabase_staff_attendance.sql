-- Migration: Staff Attendance Table for SALONIQ CRM
-- Synchronized across Staff Dashboard, Manager Dashboard, and Admin Dashboard

create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null,
  staff_name text not null,
  shop_id bigint not null references public.shops(id) on delete cascade,
  shop_name text not null,
  date date not null,
  punch_in_time text,
  status text not null check (status in ('PRESENT', 'ABSENT', 'PENDING')),
  is_approved boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Unique index to prevent duplicate punch-ins for the same staff member on the same date
create unique index if not exists staff_attendance_staff_date_uidx
  on public.staff_attendance (staff_id, date);

-- Secondary indexes for fast dashboard queries and multi-shop filtering
create index if not exists staff_attendance_shop_date_idx
  on public.staff_attendance (shop_id, date);

create index if not exists staff_attendance_status_idx
  on public.staff_attendance (status);

-- Enable Row Level Security (RLS)
alter table public.staff_attendance enable row level security;

-- Authenticated users are always constrained to the shop from their
-- authoritative profile. Staff may punch in for that shop; only Admin/Manager
-- roles may approve or override attendance. Anonymous access is denied.
revoke all on public.staff_attendance from anon;
grant select, insert, update on public.staff_attendance to authenticated;

-- Remove policy names from the original local draft if it was ever applied.
drop policy if exists "Allow read access to staff attendance" on public.staff_attendance;
drop policy if exists "Allow insert access to staff attendance" on public.staff_attendance;
drop policy if exists "Allow update access to staff attendance" on public.staff_attendance;
drop policy if exists "Allow delete access to staff attendance" on public.staff_attendance;

drop policy if exists staff_attendance_shop_read on public.staff_attendance;
create policy staff_attendance_shop_read
  on public.staff_attendance for select to authenticated
  using (
    public.get_auth_user_role() = 'SUPER_ADMIN'
    or shop_id = public.get_auth_user_shop_id()
  );

drop policy if exists staff_attendance_staff_insert on public.staff_attendance;
create policy staff_attendance_staff_insert
  on public.staff_attendance for insert to authenticated
  with check (
    shop_id = public.get_auth_user_shop_id()
    and public.get_auth_user_role() in ('ADMIN', 'MANAGER', 'STAFF')
  );

drop policy if exists staff_attendance_manager_update on public.staff_attendance;
create policy staff_attendance_manager_update
  on public.staff_attendance for update to authenticated
  using (
    public.get_auth_user_role() = 'SUPER_ADMIN'
    or (
      public.get_auth_user_role() in ('ADMIN', 'MANAGER')
      and shop_id = public.get_auth_user_shop_id()
    )
  )
  with check (
    public.get_auth_user_role() = 'SUPER_ADMIN'
    or (
      public.get_auth_user_role() in ('ADMIN', 'MANAGER')
      and shop_id = public.get_auth_user_shop_id()
    )
  );
