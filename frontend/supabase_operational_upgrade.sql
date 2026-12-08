-- Additive operational upgrade. It does not delete or replace existing data.
create extension if not exists "uuid-ossp";

create table if not exists public.staff_members (
  id uuid primary key default uuid_generate_v4(),
  shop_id bigint not null references public.shops(id) on delete cascade,
  name text not null,
  role text not null,
  photo text,
  available boolean not null default true,
  specialties text[] not null default '{}',
  rating numeric(3,2) not null default 0,
  next_available timestamptz,
  working_start time default '09:00',
  working_end time default '18:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.appointments
  add column if not exists staff_member_id uuid references public.staff_members(id) on delete set null;

alter table public.staff_members
  add column if not exists credits numeric(12,2) not null default 0 check (credits >= 0),
  add column if not exists credit_history jsonb not null default '[]'::jsonb,
  add column if not exists staff_type text not null default 'REGULAR_STAFF' check (staff_type in ('ADMIN_STAFF', 'MANAGER_STAFF', 'REGULAR_STAFF'));

alter table public.staff_members enable row level security;

do $$ begin
  drop policy if exists authenticated_manage on public.staff_members;
  drop policy if exists staff_members_admin_manager_isolation on public.staff_members;

  create policy staff_members_admin_manager_isolation on public.staff_members
    for all to authenticated
    using (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
      or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
      or (public.get_auth_user_role() = 'STAFF' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
    )
    with check (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
      or (
        public.get_auth_user_role() = 'MANAGER' 
        and (shop_id is null or shop_id = public.get_auth_user_shop_id())
        -- Managers cannot create or elevate staff to ADMIN_STAFF or MANAGER_STAFF
        and (staff_type = 'REGULAR_STAFF')
      )
    );

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'staff_members' and policyname = 'public_read_available_staff'
  ) then
    create policy public_read_available_staff on public.staff_members
      for select to anon using (available = true);
  end if;
end $$;

-- Enable MANAGER role in profiles check constraint
do $$ begin
  alter table public.profiles drop constraint if exists profiles_role_check;
  alter table public.profiles add constraint profiles_role_check check (role in ('SUPER_ADMIN','ADMIN','MANAGER','STAFF','CUSTOMER'));
exception when others then null;
end $$;

-- Security helper functions
create or replace function public.get_auth_user_role()
returns text language sql stable security definer as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.get_auth_user_shop_id()
returns bigint language sql stable security definer as $$
  select coalesce(
    (select shop_id from public.profiles where id = auth.uid() limit 1),
    (select shop_id from public.staff_members where profile_user_id = auth.uid() limit 1)
  );
$$;

create or replace function public.get_auth_staff_id()
returns uuid language sql stable security definer as $$
  select coalesce(
    (select staff_id from public.profiles where id = auth.uid() limit 1),
    (select id from public.staff_members where profile_user_id = auth.uid() limit 1)
  );
$$;

-- Operational RLS on public.customers
alter table public.customers enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'customers' and policyname = 'customers_role_and_shop_isolation'
  ) then
    create policy customers_role_and_shop_isolation on public.customers
      for all to authenticated
      using (
        -- Admins have global access to customers across all 7 shops
        public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
        -- Managers can access customers belonging to their assigned shop
        or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
        -- Staff can only access customer records for their assigned shop for the appointment booking workflow
        or (public.get_auth_user_role() = 'STAFF' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
      )
      with check (
        public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
        or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
        or (public.get_auth_user_role() = 'STAFF' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
      );
  end if;
end $$;

-- Operational RLS on public.appointments
alter table public.appointments enable row level security;

do $$ begin
  drop policy if exists appointments_role_and_staff_isolation on public.appointments;

  create policy appointments_role_and_staff_isolation on public.appointments
    for all to authenticated
    using (
      -- Admins have global access
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
      -- Managers can access appointments within their assigned branch
      or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
      -- Staff can only view and update their own assigned appointments
      or (public.get_auth_user_role() = 'STAFF' and (
        staff_member_id = public.get_auth_staff_id()
        or employee_id = public.get_auth_staff_id()::text
      ))
    )
    with check (
      (
        public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
        or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
        or (public.get_auth_user_role() = 'STAFF' and (
          staff_member_id = public.get_auth_staff_id()
          or employee_id = public.get_auth_staff_id()::text
        ))
      )
      -- Ensure linked customer belongs to the appointment shop
      and (
        customer_id is null
        or exists (
          select 1 from public.customers c
          where c.id = customer_id and c.shop_id = appointments.shop_id
        )
      )
    );
end $$;

-- Operational staff_expenses table for Payments Tally module
create table if not exists public.staff_expenses (
  id uuid primary key default gen_random_uuid(),
  shop_id bigint references public.shops(id) on delete cascade,
  staff_id text not null,
  staff_name text,
  expense_date date not null,
  amount numeric(12,2) not null check (amount > 0),
  category text not null default 'General',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_staff_expenses_lookup 
  on public.staff_expenses(shop_id, staff_id, expense_date);

alter table public.staff_expenses enable row level security;

do $$ begin
  drop policy if exists staff_expenses_admin_access on public.staff_expenses;
  create policy staff_expenses_admin_access on public.staff_expenses
    for all to authenticated
    using (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
      or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
    )
    with check (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
      or (public.get_auth_user_role() = 'MANAGER' and (shop_id is null or shop_id = public.get_auth_user_shop_id()))
    );
end $$;
