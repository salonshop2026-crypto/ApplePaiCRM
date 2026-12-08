-- ==============================================================================
-- SALONIQ CRM: Simplified Image-First Hero Banners & Public Notifications Schema
-- Additive migration: safely creates/alters tables, indexes, and Row Level Security (RLS)
-- ==============================================================================

create extension if not exists "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. HERO BANNERS TABLE (Image-First)
-- ------------------------------------------------------------------------------
create table if not exists public.hero_banners (
  id uuid primary key default uuid_generate_v4(),
  shop_id bigint references public.shops(id) on delete cascade,
  image_url text not null,
  duration_type text not null default 'permanent' check (duration_type in ('permanent', 'specific_date')),
  end_date timestamptz,
  display_order integer not null default 0,
  is_active boolean not null default true,
  title text default '',
  headline text default '',
  subtitle text default '',
  mobile_image_url text,
  cta_text text default '',
  cta_url text default '',
  badge text default '',
  start_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure title and headline are nullable in case table was created with previous schema
do $$ begin
  alter table public.hero_banners alter column title drop not null;
  alter table public.hero_banners alter column headline drop not null;
  alter table public.hero_banners add column if not exists duration_type text not null default 'permanent';
exception when others then null;
end $$;

create index if not exists hero_banners_active_order_idx 
  on public.hero_banners(is_active, display_order);

alter table public.hero_banners enable row level security;

-- Policies for hero_banners:
-- Public can read active banners (permanent or within end_date)
do $$ begin
  drop policy if exists hero_banners_public_read on public.hero_banners;
  create policy hero_banners_public_read on public.hero_banners
    for select to anon, authenticated
    using (
      is_active = true 
      and (duration_type = 'permanent' or end_date is null or end_date >= now())
    );
end $$;

-- Administrators can perform full CRUD on hero_banners
do $$ begin
  drop policy if exists hero_banners_admin_all on public.hero_banners;
  create policy hero_banners_admin_all on public.hero_banners
    for all to authenticated
    using (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
    )
    with check (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
    );
end $$;

-- ------------------------------------------------------------------------------
-- 2. PUBLIC NOTIFICATIONS & PROMOTIONAL FLYERS TABLE
-- ------------------------------------------------------------------------------
create table if not exists public.public_notifications (
  id uuid primary key default uuid_generate_v4(),
  shop_id bigint references public.shops(id) on delete cascade,
  type text not null default 'notification' check (type in ('notification', 'flyer')),
  title text default '',
  message text default '',
  image_url text,
  duration_type text not null default 'permanent' check (duration_type in ('permanent', 'specific_date')),
  expires_at timestamptz,
  status text not null default 'published' check (status in ('draft', 'published', 'cancelled')),
  category text default 'general',
  audience text default 'all',
  cta_text text default '',
  cta_url text default '',
  scheduled_at timestamptz,
  sent_count integer not null default 0,
  read_count integer not null default 0,
  click_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure image_url, title, and message are flexible and additive migration applied
do $$ begin
  alter table public.public_notifications alter column image_url drop not null;
  alter table public.public_notifications alter column title drop not null;
  alter table public.public_notifications alter column message drop not null;
  alter table public.public_notifications add column if not exists type text not null default 'notification';
  alter table public.public_notifications add column if not exists duration_type text not null default 'permanent';
exception when others then null;
end $$;

create index if not exists public_notifications_status_idx 
  on public.public_notifications(status, expires_at);

alter table public.public_notifications enable row level security;

-- Policies for public_notifications:
-- Public can read published notifications
do $$ begin
  drop policy if exists public_notifications_public_read on public.public_notifications;
  create policy public_notifications_public_read on public.public_notifications
    for select to anon, authenticated
    using (status = 'published' or status is null);
end $$;

-- Administrators can manage all public notifications
do $$ begin
  drop policy if exists public_notifications_admin_all on public.public_notifications;
  create policy public_notifications_admin_all on public.public_notifications
    for all to authenticated
    using (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
    )
    with check (
      public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN')
    );
end $$;

-- ------------------------------------------------------------------------------
-- 3. USER NOTIFICATION READ STATUS
-- ------------------------------------------------------------------------------
create table if not exists public.user_notification_reads (
  id uuid primary key default uuid_generate_v4(),
  notification_id uuid not null references public.public_notifications(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  device_id text,
  read_at timestamptz not null default now(),
  constraint user_notification_unique unique (notification_id, user_id, device_id)
);

alter table public.user_notification_reads enable row level security;

do $$ begin
  drop policy if exists user_notification_reads_policy on public.user_notification_reads;
  create policy user_notification_reads_policy on public.user_notification_reads
    for all to anon, authenticated
    using (
      (auth.uid() is not null and user_id = auth.uid())
      or (device_id is not null)
      or (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    )
    with check (
      (auth.uid() is not null and user_id = auth.uid())
      or (device_id is not null)
      or (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    );
end $$;

-- ------------------------------------------------------------------------------
-- 4. USER NOTIFICATION DISMISSALS (Per-User Deletion of Read Notifications)
-- ------------------------------------------------------------------------------
create table if not exists public.user_notification_dismissals (
  id uuid primary key default uuid_generate_v4(),
  notification_id uuid not null references public.public_notifications(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  device_id text,
  dismissed_at timestamptz not null default now(),
  constraint user_dismissal_unique unique (notification_id, user_id, device_id)
);

alter table public.user_notification_dismissals enable row level security;

do $$ begin
  drop policy if exists user_notification_dismissals_policy on public.user_notification_dismissals;
  create policy user_notification_dismissals_policy on public.user_notification_dismissals
    for all to anon, authenticated
    using (
      (auth.uid() is not null and user_id = auth.uid())
      or (device_id is not null)
      or (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    )
    with check (
      (auth.uid() is not null and user_id = auth.uid())
      or (device_id is not null)
      or (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    );
end $$;

-- ------------------------------------------------------------------------------
-- 5. PUSH SUBSCRIPTIONS TABLE
-- ------------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default uuid_generate_v4(),
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  user_id uuid references auth.users(id) on delete set null,
  device_id text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

do $$ begin
  drop policy if exists push_subscriptions_policy on public.push_subscriptions;
  create policy push_subscriptions_policy on public.push_subscriptions
    for all to anon, authenticated
    using (true)
    with check (true);
end $$;
