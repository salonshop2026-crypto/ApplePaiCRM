-- ==============================================================================
-- SALONIQ CRM: Homepage Content Management Schema & RLS Migration
-- Additive, non-destructive migration for:
-- 1. Hero Banners (idempotent check)
-- 2. Director / About section (singleton)
-- 3. Promotional Scrolling Banner Marquee
-- 4. Our Salon Spaces collection
-- ==============================================================================

create extension if not exists "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. HERO BANNERS (Verification & Idempotency)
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

create index if not exists hero_banners_active_order_idx
  on public.hero_banners(is_active, display_order);

alter table public.hero_banners enable row level security;

do $$ begin
  drop policy if exists hero_banners_public_read on public.hero_banners;
  create policy hero_banners_public_read on public.hero_banners
    for select to anon, authenticated
    using (
      is_active = true
      and (duration_type = 'permanent' or end_date is null or end_date >= now())
    );
exception when others then null;
end $$;

do $$ begin
  drop policy if exists hero_banners_admin_all on public.hero_banners;
  create policy hero_banners_admin_all on public.hero_banners
    for all to authenticated
    using (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    with check (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;


-- ------------------------------------------------------------------------------
-- 2. HOMEPAGE DIRECTOR / ABOUT CONTENT (Singleton)
-- ------------------------------------------------------------------------------
create table if not exists public.homepage_director_content (
  singleton boolean primary key default true check (singleton),
  photo_url text not null default 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754283/saloniq/public/static/director-profile.jpg',
  tag text not null default 'FOUNDER & DIRECTOR',
  director_name text not null default 'Gaurav C. Shinde',
  designation text not null default 'Salon Director & Creative Hair Specialist',
  experience_label text not null default '8+ Years of Artistry',
  bio text not null default 'Guided by over 8 years of devotion to luxury hair architecture, precision styling, and personalized grooming therapies, Gaurav established G-Spirit Salon to deliver an unmatched standard of artistry and hospitality.',
  whatsapp_url text default 'https://wa.me/918408018194',
  instagram_url text default 'https://www.instagram.com/g_spirit_unisex_salon_?vrfl=YjlqYW9vZXc1dnA1',
  facebook_url text default 'https://www.facebook.com/share/1Dvy9FmXJs/',
  youtube_url text default 'https://youtube.com/@gspiritunisexsalon1737?si=35YObzzTzMtbh4-0',
  stat_experience_value text default '8+',
  stat_experience_label text default 'Years of experience',
  stat_rating_value text default '4.9',
  stat_rating_label text default 'Client rating',
  stat_locations_value text default '6',
  stat_locations_label text default 'Salon locations',
  stat_certified_value text default '100%',
  stat_certified_label text default 'Certified',
  updated_at timestamptz not null default now()
);

alter table public.homepage_director_content enable row level security;

-- Public read for director content
do $$ begin
  drop policy if exists homepage_director_public_read on public.homepage_director_content;
  create policy homepage_director_public_read on public.homepage_director_content
    for select to anon, authenticated
    using (true);
exception when others then null;
end $$;

-- Admin write for director content
do $$ begin
  drop policy if exists homepage_director_admin_all on public.homepage_director_content;
  create policy homepage_director_admin_all on public.homepage_director_content
    for all to authenticated
    using (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    with check (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;

-- Seed default singleton record if not present
insert into public.homepage_director_content (singleton)
values (true)
on conflict (singleton) do nothing;


-- ------------------------------------------------------------------------------
-- 3. HOMEPAGE PROMOTIONAL SCROLLING BANNERS (Marquee Train)
-- ------------------------------------------------------------------------------
create table if not exists public.homepage_promotional_banners (
  id uuid primary key default uuid_generate_v4(),
  image_url text not null,
  title text default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists homepage_promo_banners_order_idx
  on public.homepage_promotional_banners(is_active, display_order);

alter table public.homepage_promotional_banners enable row level security;

-- Public can read active promotional banners
do $$ begin
  drop policy if exists homepage_promo_banners_public_read on public.homepage_promotional_banners;
  create policy homepage_promo_banners_public_read on public.homepage_promotional_banners
    for select to anon, authenticated
    using (is_active = true or public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;

-- Admin can manage all promotional banners
do $$ begin
  drop policy if exists homepage_promo_banners_admin_all on public.homepage_promotional_banners;
  create policy homepage_promo_banners_admin_all on public.homepage_promotional_banners
    for all to authenticated
    using (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    with check (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;

-- Seed initial promotional banners if table is empty
do $$
begin
  if not exists (select 1 from public.homepage_promotional_banners limit 1) then
    insert into public.homepage_promotional_banners (image_url, title, display_order, is_active)
    values
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754281/saloniq/public/director/team-success.png', 'G-Spirit Team - Teamwork is the Key to Success', 0, true),
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754274/saloniq/public/director/5-generations.png', 'Since 1930 - Tradition of 5 Generations in Talegaon', 1, true),
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754278/saloniq/public/director/products-stylist.png', 'Your Personal Stylist - Professional Retail & Styling', 2, true);
  end if;
end $$;


-- ------------------------------------------------------------------------------
-- 4. HOMEPAGE SALON SPACES
-- ------------------------------------------------------------------------------
create table if not exists public.homepage_salon_spaces (
  id uuid primary key default uuid_generate_v4(),
  title text not null,
  subtitle text default '',
  image_url text not null,
  icon_name text not null default 'Scissors',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists homepage_salon_spaces_order_idx
  on public.homepage_salon_spaces(is_active, display_order);

alter table public.homepage_salon_spaces enable row level security;

-- Public can read active salon spaces
do $$ begin
  drop policy if exists homepage_salon_spaces_public_read on public.homepage_salon_spaces;
  create policy homepage_salon_spaces_public_read on public.homepage_salon_spaces
    for select to anon, authenticated
    using (is_active = true or public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;

-- Admin can manage all salon spaces
do $$ begin
  drop policy if exists homepage_salon_spaces_admin_all on public.homepage_salon_spaces;
  create policy homepage_salon_spaces_admin_all on public.homepage_salon_spaces
    for all to authenticated
    using (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'))
    with check (public.get_auth_user_role() in ('SUPER_ADMIN', 'ADMIN'));
exception when others then null;
end $$;

-- Seed initial salon spaces if table is empty
do $$
begin
  if not exists (select 1 from public.homepage_salon_spaces limit 1) then
    insert into public.homepage_salon_spaces (title, subtitle, image_url, icon_name, display_order, is_active)
    values
      ('Styling Arena', 'Ergonomic hydraulic chairs, ambient vanity mirrors & daylight illumination', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754364/saloniq/public/spaces/styling-arena.jpg', 'Scissors', 0, true),
      ('Executive Floor', 'Spacious styling stations, professional styling trolleys & air-conditioned lounge', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754360/saloniq/public/spaces/salon-floor.jpg', 'Droplets', 1, true),
      ('Storefront & Entrance', 'Signature G-Spirit facade, glass entrance & welcoming reception lounge', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754359/saloniq/public/spaces/salon-entrance.jpg', 'Crown', 2, true),
      ('Honors & Boutique', 'Prestigious industry awards, sacred blessing shrine & professional product showcase', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754362/saloniq/public/spaces/salon-reception.jpg', 'Award', 3, true);
  end if;
end $$;
