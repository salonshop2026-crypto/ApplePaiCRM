-- Generated from ../../supabase-schema.md sections 4.1-4.9.
-- Phase 1 is additive: it does not rename, update, or delete any public table or row.
-- The application remains on the legacy public schema until a later verified cutover.

begin;

create schema if not exists salon_v2;
revoke all on schema salon_v2 from anon, authenticated;
grant usage on schema salon_v2 to service_role;


create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create or replace function salon_v2.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table salon_v2.business_profile (
  singleton boolean primary key default true check (singleton),
  legal_name text not null,
  display_name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  owner_full_name text not null,
  primary_phone_number text,
  secondary_phone_number text,
  email_address text,
  website_url text,
  logo_image_url text,
  logo_image_public_id text,
  favicon_image_url text,
  favicon_image_public_id text,
  currency_code text not null default 'INR' check (currency_code ~ '^[A-Z]{3}$'),
  timezone_name text not null default 'Asia/Kolkata',
  country_code text not null default 'IN' check (country_code ~ '^[A-Z]{2}$'),
  tax_registration_number text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table salon_v2.business_settings (
  singleton boolean primary key default true check (singleton),
  public_catalog_branch_id uuid,
  default_appointment_slot_minutes integer not null default 15 check (default_appointment_slot_minutes between 5 and 240),
  minimum_booking_notice_minutes integer not null default 0 check (minimum_booking_notice_minutes >= 0),
  maximum_advance_booking_days integer not null default 90 check (maximum_advance_booking_days between 1 and 730),
  cancellation_cutoff_minutes integer not null default 0 check (cancellation_cutoff_minutes >= 0),
  is_online_booking_enabled boolean not null default true,
  is_online_store_enabled boolean not null default true,
  is_customer_signup_enabled boolean not null default true,
  is_push_notification_enabled boolean not null default true,
  invoice_prefix text not null default 'INV',
  order_prefix text not null default 'ORD',
  appointment_prefix text not null default 'APT',
  updated_at timestamptz not null default now()
);

create table salon_v2.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  branch_code text not null unique,
  address_line_1 text,
  address_line_2 text,
  locality text,
  city text,
  state_name text,
  postal_code text,
  country_code text not null default 'IN' check (country_code ~ '^[A-Z]{2}$'),
  latitude numeric(9,6),
  longitude numeric(9,6),
  phone_number text,
  email_address text,
  manager_name text,
  opening_hours_json jsonb not null default '{}'::jsonb check (jsonb_typeof(opening_hours_json) = 'object'),
  cover_image_url text,
  cover_image_public_id text,
  rating numeric(3,2) not null default 0 check (rating between 0 and 5),
  display_order integer not null default 0,
  is_publicly_visible boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index branches_name_lower_uidx on salon_v2.branches (lower(name));

alter table salon_v2.business_settings
  add constraint business_settings_public_catalog_branch_fk
  foreign key (public_catalog_branch_id) references salon_v2.branches(id) on delete set null;

create table salon_v2.user_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  email_address text not null,
  phone_number text,
  role_code text not null check (role_code in ('owner','admin','manager','staff','customer')),
  profile_image_url text,
  profile_image_public_id text,
  date_of_birth date,
  gender_code text check (gender_code is null or gender_code in ('male','female','non_binary','prefer_not_to_say')),
  is_active boolean not null default true,
  is_first_login boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index user_profiles_email_lower_uidx on salon_v2.user_profiles (lower(email_address));
create unique index user_profiles_one_owner_uidx on salon_v2.user_profiles (role_code) where role_code = 'owner';

create table salon_v2.user_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  user_profile_id uuid not null references salon_v2.user_profiles(id) on delete cascade,
  branch_id uuid not null references salon_v2.branches(id) on delete cascade,
  assignment_role_code text not null check (assignment_role_code in ('owner','admin','manager','staff')),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_profile_id, branch_id)
);

create unique index user_branch_assignments_one_primary_uidx
  on salon_v2.user_branch_assignments (user_profile_id)
  where is_primary;

create or replace function salon_v2.current_user_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select id from salon_v2.user_profiles where auth_user_id = auth.uid() and is_active limit 1;
$$;

create or replace function salon_v2.current_user_role()
returns text
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select role_code from salon_v2.user_profiles where auth_user_id = auth.uid() and is_active limit 1;
$$;

create or replace function salon_v2.is_owner_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(salon_v2.current_user_role() in ('owner','admin'), false);
$$;

create or replace function salon_v2.is_management()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(salon_v2.current_user_role() in ('owner','admin','manager'), false);
$$;

create or replace function salon_v2.can_access_branch(target_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select case
    when salon_v2.is_owner_or_admin() then true
    else exists (
      select 1 from salon_v2.user_branch_assignments uba
      where uba.user_profile_id = salon_v2.current_user_profile_id()
        and uba.branch_id = target_branch_id
    )
  end;
$$;

revoke all on function salon_v2.current_user_profile_id() from public;
revoke all on function salon_v2.current_user_role() from public;
revoke all on function salon_v2.is_owner_or_admin() from public;
revoke all on function salon_v2.is_management() from public;
revoke all on function salon_v2.can_access_branch(uuid) from public;
grant execute on function salon_v2.current_user_profile_id() to authenticated;
grant execute on function salon_v2.current_user_role() to authenticated;
grant execute on function salon_v2.is_owner_or_admin() to authenticated;
grant execute on function salon_v2.is_management() to authenticated;
grant execute on function salon_v2.can_access_branch(uuid) to authenticated;


create table salon_v2.staff_members (
  id uuid primary key default gen_random_uuid(),
  user_profile_id uuid unique references salon_v2.user_profiles(id) on delete set null,
  employee_code text not null unique,
  full_name text not null,
  email_address text,
  phone_number text,
  staff_type_code text not null default 'employee' check (staff_type_code in ('employee','contractor','freelancer')),
  job_title text,
  profile_image_url text,
  profile_image_public_id text,
  specialties text[] not null default '{}',
  rating numeric(3,2) not null default 0 check (rating between 0 and 5),
  is_available boolean not null default true,
  is_active boolean not null default true,
  hired_on date,
  terminated_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (terminated_on is null or hired_on is null or terminated_on >= hired_on)
);

create table salon_v2.staff_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_member_id uuid not null references salon_v2.staff_members(id) on delete cascade,
  branch_id uuid not null references salon_v2.branches(id) on delete cascade,
  working_start_time time,
  working_end_time time,
  effective_from_date date not null default current_date,
  effective_to_date date,
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_member_id, branch_id, effective_from_date),
  check (working_end_time is null or working_start_time is null or working_end_time > working_start_time),
  check (effective_to_date is null or effective_to_date >= effective_from_date)
);

create unique index staff_branch_assignments_one_primary_uidx
  on salon_v2.staff_branch_assignments (staff_member_id)
  where is_primary and is_active;

create table salon_v2.customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  phone_number text not null,
  email_address text,
  date_of_birth date,
  gender_code text check (gender_code is null or gender_code in ('male','female','non_binary','prefer_not_to_say')),
  profile_image_url text,
  profile_image_public_id text,
  preferred_services text[] not null default '{}',
  notes text,
  first_visit_at timestamptz,
  last_visit_at timestamptz,
  visit_count integer not null default 0 check (visit_count >= 0),
  total_spent_amount numeric(12,2) not null default 0 check (total_spent_amount >= 0),
  pending_amount numeric(12,2) not null default 0 check (pending_amount >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index customers_phone_uidx on salon_v2.customers (phone_number);
create unique index customers_email_lower_uidx on salon_v2.customers (lower(email_address)) where email_address is not null;

create table salon_v2.private_documents (
  id uuid primary key default gen_random_uuid(),
  owner_type_code text not null check (owner_type_code in ('user_profile','staff_member','customer','business')),
  owner_record_id uuid,
  document_type_code text not null check (document_type_code in ('aadhaar','pan','passport','driving_license','tax_registration','business_license','other')),
  document_number_encrypted text,
  document_url text not null,
  document_public_id text not null,
  cloudinary_asset_id text,
  is_verified boolean not null default false,
  verified_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  verified_at timestamptz,
  expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((owner_type_code = 'business' and owner_record_id is null) or (owner_type_code <> 'business' and owner_record_id is not null)),
  check ((is_verified = false and verified_at is null) or (is_verified = true and verified_at is not null))
);

create index private_documents_owner_idx on salon_v2.private_documents (owner_type_code, owner_record_id);


create table salon_v2.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_code text not null,
  description text,
  cover_image_url text,
  cover_image_public_id text,
  default_duration_minutes integer not null check (default_duration_minutes between 5 and 1440),
  gender_applicability_code text not null default 'all' check (gender_applicability_code in ('all','men','women','children')),
  badge_text text,
  display_order integer not null default 0,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index services_name_category_uidx on salon_v2.services (lower(name), category_code);

create table salon_v2.service_variants (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references salon_v2.services(id) on delete cascade,
  name text not null,
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  default_price_amount numeric(12,2) not null check (default_price_amount >= 0),
  price_type_code text not null default 'fixed' check (price_type_code in ('fixed','starting_from','range','consultation')),
  maximum_price_amount numeric(12,2),
  price_notes text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (maximum_price_amount is null or maximum_price_amount >= default_price_amount)
);

create unique index service_variants_service_name_uidx
  on salon_v2.service_variants (service_id, lower(name));

create table salon_v2.branch_service_prices (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete cascade,
  service_variant_id uuid not null references salon_v2.service_variants(id) on delete cascade,
  price_amount numeric(12,2) not null check (price_amount >= 0),
  maximum_price_amount numeric(12,2),
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, service_variant_id),
  check (maximum_price_amount is null or maximum_price_amount >= price_amount)
);

create index branch_service_prices_public_idx on salon_v2.branch_service_prices (branch_id, is_available);


create table salon_v2.expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  staff_member_id uuid references salon_v2.staff_members(id) on delete set null,
  expense_number text not null unique,
  expense_type_code text not null check (expense_type_code in ('operational','staff_reimbursement','salary_advance','inventory_related','rent','utilities','marketing','maintenance','travel','other')),
  title text not null,
  category_code text,
  amount numeric(12,2) not null check (amount > 0),
  expense_date date not null,
  payment_status_code text not null default 'paid' check (payment_status_code in ('unpaid','partially_paid','paid','cancelled')),
  reference_number text,
  notes text,
  deferred_to_month date,
  created_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deferred_to_month is null or date_trunc('month', deferred_to_month)::date = deferred_to_month)
);

create index expenses_branch_date_idx on salon_v2.expenses (branch_id, expense_date desc);
create index expenses_staff_date_idx on salon_v2.expenses (staff_member_id, expense_date desc) where staff_member_id is not null;

create table salon_v2.expense_receipts (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references salon_v2.expenses(id) on delete cascade,
  receipt_image_url text not null,
  receipt_image_public_id text not null,
  cloudinary_asset_id text,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (expense_id, receipt_image_public_id)
);

create table salon_v2.staff_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  request_key uuid unique,
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  staff_member_id uuid not null references salon_v2.staff_members(id) on delete restrict,
  transaction_type_code text not null check (transaction_type_code in ('credit_given','repayment','salary_deduction','adjustment_in','adjustment_out')),
  amount numeric(12,2) not null check (amount > 0),
  occurred_at timestamptz not null default now(),
  related_expense_id uuid references salon_v2.expenses(id) on delete set null,
  notes text,
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index staff_credit_transactions_staff_idx on salon_v2.staff_credit_transactions (staff_member_id, occurred_at);

create table salon_v2.staff_settlements (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  staff_member_id uuid not null references salon_v2.staff_members(id) on delete restrict,
  settlement_month date not null check (date_trunc('month', settlement_month)::date = settlement_month),
  service_revenue_amount numeric(12,2) not null default 0 check (service_revenue_amount >= 0),
  commission_amount numeric(12,2) not null default 0 check (commission_amount >= 0),
  expense_amount numeric(12,2) not null default 0 check (expense_amount >= 0),
  credit_deduction_amount numeric(12,2) not null default 0 check (credit_deduction_amount >= 0),
  bonus_amount numeric(12,2) not null default 0 check (bonus_amount >= 0),
  net_settlement_amount numeric(12,2) not null,
  status_code text not null default 'draft' check (status_code in ('draft','approved','paid','cancelled')),
  settled_at timestamptz,
  settled_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, staff_member_id, settlement_month)
);

create table salon_v2.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  staff_member_id uuid not null references salon_v2.staff_members(id) on delete restrict,
  attendance_date date not null,
  punch_in_at timestamptz,
  punch_out_at timestamptz,
  status_code text not null default 'present' check (status_code in ('present','absent','half_day','leave','weekly_off','holiday')),
  approval_status_code text not null default 'pending' check (approval_status_code in ('pending','approved','rejected')),
  approved_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, staff_member_id, attendance_date),
  check (punch_out_at is null or punch_in_at is null or punch_out_at >= punch_in_at),
  check ((approval_status_code = 'approved' and approved_at is not null) or approval_status_code <> 'approved')
);


create table salon_v2.site_assets (
  id uuid primary key default gen_random_uuid(),
  asset_key text not null unique check (asset_key ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  title text,
  image_url text not null,
  image_public_id text not null,
  cloudinary_asset_id text,
  alt_text text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table salon_v2.hero_banners (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  title text,
  headline text,
  subtitle text,
  badge_text text,
  desktop_image_url text not null,
  desktop_image_public_id text not null,
  mobile_image_url text,
  mobile_image_public_id text,
  call_to_action_text text,
  call_to_action_url text,
  starts_at timestamptz,
  ends_at timestamptz,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create index hero_banners_display_idx on salon_v2.hero_banners (is_active, display_order);

create table salon_v2.promotional_banners (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  title text,
  image_url text not null,
  image_public_id text not null,
  cloudinary_asset_id text,
  alt_text text not null,
  destination_url text,
  starts_at timestamptz,
  ends_at timestamptz,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table salon_v2.salon_spaces (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  name text not null,
  description text,
  cover_image_url text not null,
  cover_image_public_id text not null,
  cloudinary_asset_id text,
  alt_text text not null,
  icon_code text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table salon_v2.director_profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  designation text not null,
  tag_text text,
  experience_label text,
  biography text not null,
  profile_image_url text not null,
  profile_image_public_id text not null,
  cloudinary_asset_id text,
  whatsapp_url text,
  instagram_url text,
  facebook_url text,
  youtube_url text,
  statistics_json jsonb not null default '[]'::jsonb check (jsonb_typeof(statistics_json) = 'array'),
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table salon_v2.style_showcase_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  service_id uuid references salon_v2.services(id) on delete set null,
  title text not null,
  category_code text not null,
  description text,
  price_amount numeric(12,2) check (price_amount is null or price_amount >= 0),
  media_type_code text not null default 'before_after' check (media_type_code in ('single_image','before_after','video')),
  primary_image_url text,
  primary_image_public_id text,
  before_image_url text,
  before_image_public_id text,
  after_image_url text,
  after_image_public_id text,
  video_url text,
  video_public_id text,
  display_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (media_type_code = 'single_image' and primary_image_url is not null)
    or (media_type_code = 'before_after' and before_image_url is not null and after_image_url is not null)
    or (media_type_code = 'video' and video_url is not null)
  )
);

create table salon_v2.customer_saved_styles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references salon_v2.customers(id) on delete cascade,
  style_showcase_item_id uuid not null references salon_v2.style_showcase_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (customer_id, style_showcase_item_id)
);


create table salon_v2.notifications (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  notification_type_code text not null default 'general' check (notification_type_code in ('general','offer','appointment','store_order','system')),
  title text not null,
  message text not null,
  notification_image_url text,
  notification_image_public_id text,
  call_to_action_text text,
  call_to_action_url text,
  status_code text not null default 'draft' check (status_code in ('draft','scheduled','published','cancelled','expired')),
  scheduled_at timestamptz,
  expires_at timestamptz,
  published_at timestamptz,
  created_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at is null or scheduled_at is null or expires_at > scheduled_at)
);

create table salon_v2.notification_audiences (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references salon_v2.notifications(id) on delete cascade,
  audience_role_code text not null check (audience_role_code in ('public','all_authenticated','owner','admin','manager','staff','customer')),
  unique (notification_id, audience_role_code)
);

create table salon_v2.notification_events (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references salon_v2.notifications(id) on delete cascade,
  user_profile_id uuid references salon_v2.user_profiles(id) on delete cascade,
  device_id text,
  event_type_code text not null check (event_type_code in ('delivered','read','clicked','dismissed')),
  occurred_at timestamptz not null default now(),
  check (user_profile_id is not null or device_id is not null)
);

create unique index notification_events_unique_user_event_uidx
  on salon_v2.notification_events (notification_id, user_profile_id, event_type_code)
  where user_profile_id is not null;
create unique index notification_events_unique_device_event_uidx
  on salon_v2.notification_events (notification_id, device_id, event_type_code)
  where user_profile_id is null and device_id is not null;

create table salon_v2.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_profile_id uuid references salon_v2.user_profiles(id) on delete cascade,
  device_id text,
  endpoint text not null unique,
  p256dh_key text not null,
  auth_key text not null,
  user_agent text,
  is_active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_profile_id is not null or device_id is not null)
);

create table salon_v2.idempotency_requests (
  id uuid primary key,
  operation_code text not null,
  actor_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  request_hash text,
  request_payload jsonb not null default '{}'::jsonb,
  response_payload jsonb,
  status_code text not null default 'started' check (status_code in ('started','completed','failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz,
  unique (operation_code, id)
);

create table salon_v2.audit_logs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete set null,
  actor_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  action_code text not null,
  entity_table_name text not null,
  entity_record_id uuid,
  old_values_json jsonb,
  new_values_json jsonb,
  request_id uuid,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create index audit_logs_entity_idx on salon_v2.audit_logs (entity_table_name, entity_record_id, created_at desc);
create index audit_logs_actor_idx on salon_v2.audit_logs (actor_user_profile_id, created_at desc);


create table salon_v2.inventory_items (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  category_code text,
  brand_name text,
  description text,
  unit_code text not null default 'unit' check (unit_code in ('unit','piece','ml','litre','gram','kilogram','pack','box')),
  item_image_url text,
  item_image_public_id text,
  default_unit_cost_amount numeric(12,2) not null default 0 check (default_unit_cost_amount >= 0),
  reorder_level_quantity numeric(12,3) not null default 0 check (reorder_level_quantity >= 0),
  is_sellable boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index inventory_items_name_brand_uidx
  on salon_v2.inventory_items (lower(name), coalesce(lower(brand_name), ''));

create table salon_v2.branch_inventory_balances (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete cascade,
  inventory_item_id uuid not null references salon_v2.inventory_items(id) on delete restrict,
  available_quantity numeric(12,3) not null default 0 check (available_quantity >= 0),
  in_use_quantity numeric(12,3) not null default 0 check (in_use_quantity >= 0),
  version_number bigint not null default 0 check (version_number >= 0),
  updated_at timestamptz not null default now(),
  unique (branch_id, inventory_item_id)
);

create table salon_v2.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  inventory_item_id uuid not null references salon_v2.inventory_items(id) on delete restrict,
  movement_type_code text not null check (movement_type_code in ('opening_balance','purchase_receipt','appointment_consumption','internal_use','adjustment_in','adjustment_out','transfer_out','transfer_in','store_sale','store_return','supplier_return','wastage')),
  quantity_delta numeric(12,3) not null check (quantity_delta <> 0),
  unit_cost_amount numeric(12,2) check (unit_cost_amount is null or unit_cost_amount >= 0),
  reference_type_code text,
  reference_record_id uuid,
  request_key uuid,
  notes text,
  occurred_at timestamptz not null default now(),
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index inventory_movements_request_uidx
  on salon_v2.inventory_movements (request_key, branch_id, inventory_item_id, movement_type_code)
  where request_key is not null;
create index inventory_movements_item_time_idx on salon_v2.inventory_movements (branch_id, inventory_item_id, occurred_at desc);

create table salon_v2.inventory_allocations (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  inventory_item_id uuid not null references salon_v2.inventory_items(id) on delete restrict,
  assigned_to_type_code text check (assigned_to_type_code is null or assigned_to_type_code in ('staff_member','station','branch')),
  assigned_to_record_id uuid,
  station_name text,
  allocated_quantity numeric(12,3) not null check (allocated_quantity > 0),
  remaining_quantity numeric(12,3) not null check (remaining_quantity >= 0),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  notes text,
  created_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (remaining_quantity <= allocated_quantity),
  check (closed_at is null or closed_at >= opened_at)
);

create table salon_v2.inventory_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_number text not null unique,
  source_branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  destination_branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  status_code text not null default 'draft' check (status_code in ('draft','sent','partially_received','received','cancelled')),
  requested_at timestamptz not null default now(),
  sent_at timestamptz,
  received_at timestamptz,
  requested_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  sent_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  received_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_branch_id <> destination_branch_id)
);

create table salon_v2.inventory_transfer_items (
  id uuid primary key default gen_random_uuid(),
  inventory_transfer_id uuid not null references salon_v2.inventory_transfers(id) on delete cascade,
  inventory_item_id uuid not null references salon_v2.inventory_items(id) on delete restrict,
  requested_quantity numeric(12,3) not null check (requested_quantity > 0),
  sent_quantity numeric(12,3) not null default 0 check (sent_quantity >= 0),
  received_quantity numeric(12,3) not null default 0 check (received_quantity >= 0),
  unit_cost_amount numeric(12,2) check (unit_cost_amount is null or unit_cost_amount >= 0),
  unique (inventory_transfer_id, inventory_item_id),
  check (sent_quantity <= requested_quantity),
  check (received_quantity <= sent_quantity)
);

create table salon_v2.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  purchase_number text not null unique,
  supplier_name text not null,
  supplier_phone_number text,
  supplier_email_address text,
  supplier_address text,
  supplier_invoice_number text,
  purchase_date date not null,
  status_code text not null default 'draft' check (status_code in ('draft','ordered','partially_received','received','cancelled')),
  payment_status_code text not null default 'unpaid' check (payment_status_code in ('unpaid','partially_paid','paid','refunded')),
  subtotal_amount numeric(12,2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  balance_amount numeric(12,2) generated always as (greatest(total_amount - paid_amount, 0)) stored,
  invoice_document_url text,
  invoice_document_public_id text,
  notes text,
  received_at timestamptz,
  created_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_amount <= total_amount),
  check (total_amount = subtotal_amount - discount_amount + tax_amount)
);

create table salon_v2.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references salon_v2.purchase_orders(id) on delete cascade,
  inventory_item_id uuid references salon_v2.inventory_items(id) on delete restrict,
  item_name_snapshot text not null,
  sku_snapshot text,
  unit_code_snapshot text not null,
  ordered_quantity numeric(12,3) not null check (ordered_quantity > 0),
  received_quantity numeric(12,3) not null default 0 check (received_quantity >= 0),
  unit_cost_amount numeric(12,2) not null check (unit_cost_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  line_total_amount numeric(12,2) not null check (line_total_amount >= 0),
  check (received_quantity <= ordered_quantity)
);

create table salon_v2.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references salon_v2.purchase_orders(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  payment_method_code text not null check (payment_method_code in ('cash','upi','card','bank_transfer','cheque','other')),
  provider_reference text,
  receipt_image_url text,
  receipt_image_public_id text,
  paid_at timestamptz not null default now(),
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);


create table salon_v2.appointments (
  id uuid primary key default gen_random_uuid(),
  appointment_number text not null unique,
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  customer_id uuid references salon_v2.customers(id) on delete set null,
  primary_staff_member_id uuid references salon_v2.staff_members(id) on delete set null,
  customer_name_snapshot text not null,
  customer_phone_snapshot text,
  appointment_start_at timestamptz not null,
  appointment_end_at timestamptz not null,
  status_code text not null default 'scheduled' check (status_code in ('pending','confirmed','scheduled','in_progress','completed','cancelled','no_show')),
  booking_source_code text not null default 'admin' check (booking_source_code in ('admin','manager','staff','customer_web','walk_in','phone')),
  subtotal_amount numeric(12,2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  balance_amount numeric(12,2) generated always as (greatest(total_amount - paid_amount, 0)) stored,
  payment_status_code text not null default 'unpaid' check (payment_status_code in ('unpaid','partially_paid','paid','refunded','partially_refunded')),
  customer_notes text,
  internal_notes text,
  cancellation_reason text,
  cancelled_at timestamptz,
  cancelled_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (appointment_end_at > appointment_start_at),
  check (paid_amount <= total_amount),
  check (total_amount = subtotal_amount - discount_amount + tax_amount)
);

alter table salon_v2.appointments
  add constraint appointments_staff_time_no_overlap
  exclude using gist (
    primary_staff_member_id with =,
    tstzrange(appointment_start_at, appointment_end_at, '[)') with &&
  )
  where (primary_staff_member_id is not null and status_code not in ('cancelled','no_show'));

create index appointments_branch_start_idx on salon_v2.appointments (branch_id, appointment_start_at);
create index appointments_customer_idx on salon_v2.appointments (customer_id, appointment_start_at desc);
create index appointments_staff_idx on salon_v2.appointments (primary_staff_member_id, appointment_start_at);

create table salon_v2.appointment_services (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references salon_v2.appointments(id) on delete cascade,
  service_id uuid references salon_v2.services(id) on delete set null,
  service_variant_id uuid references salon_v2.service_variants(id) on delete set null,
  assigned_staff_member_id uuid references salon_v2.staff_members(id) on delete set null,
  service_name_snapshot text not null,
  service_variant_name_snapshot text,
  duration_minutes_snapshot integer not null check (duration_minutes_snapshot > 0),
  unit_price_amount numeric(12,2) not null check (unit_price_amount >= 0),
  quantity integer not null default 1 check (quantity > 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  line_total_amount numeric(12,2) not null check (line_total_amount >= 0),
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table salon_v2.appointment_payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references salon_v2.appointments(id) on delete restrict,
  request_key uuid unique,
  transaction_type_code text not null default 'payment' check (transaction_type_code in ('payment','refund')),
  amount numeric(12,2) not null check (amount > 0),
  payment_method_code text not null check (payment_method_code in ('cash','upi','card','bank_transfer','wallet','other')),
  payment_status_code text not null default 'completed' check (payment_status_code in ('pending','completed','failed','cancelled')),
  provider_reference text,
  receipt_image_url text,
  receipt_image_public_id text,
  paid_at timestamptz,
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  check ((payment_status_code = 'completed' and paid_at is not null) or payment_status_code <> 'completed')
);

create index appointment_payments_appointment_idx on salon_v2.appointment_payments (appointment_id, created_at);

create table salon_v2.appointment_materials (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references salon_v2.appointments(id) on delete cascade,
  appointment_service_id uuid references salon_v2.appointment_services(id) on delete set null,
  inventory_item_id uuid not null references salon_v2.inventory_items(id) on delete restrict,
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  quantity_used numeric(12,3) not null check (quantity_used > 0),
  unit_cost_amount numeric(12,2) not null default 0 check (unit_cost_amount >= 0),
  source_code text not null default 'branch_stock' check (source_code in ('branch_stock','allocation')),
  inventory_allocation_id uuid references salon_v2.inventory_allocations(id) on delete set null,
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);


create table salon_v2.store_products (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid unique references salon_v2.inventory_items(id) on delete set null,
  name text not null,
  category_code text,
  brand_name text,
  description text,
  primary_image_url text,
  primary_image_public_id text,
  selling_price_amount numeric(12,2) not null check (selling_price_amount >= 0),
  status_code text not null default 'draft' check (status_code in ('draft','active','inactive','out_of_stock')),
  display_order integer not null default 0,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index store_products_name_brand_uidx
  on salon_v2.store_products (lower(name), coalesce(lower(brand_name), ''));

create table salon_v2.store_product_images (
  id uuid primary key default gen_random_uuid(),
  store_product_id uuid not null references salon_v2.store_products(id) on delete cascade,
  image_url text not null,
  image_public_id text not null,
  cloudinary_asset_id text,
  alt_text text,
  display_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (store_product_id, image_public_id)
);

create unique index store_product_images_one_primary_uidx
  on salon_v2.store_product_images (store_product_id)
  where is_primary;

create table salon_v2.tax_rules (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references salon_v2.branches(id) on delete cascade,
  name text not null,
  rule_type_code text not null check (rule_type_code in ('tax','fee','discount')),
  calculation_type_code text not null check (calculation_type_code in ('percentage','fixed_amount')),
  rate_percentage numeric(7,4) check (rate_percentage is null or rate_percentage between 0 and 100),
  fixed_amount numeric(12,2) check (fixed_amount is null or fixed_amount >= 0),
  applies_to_code text not null default 'store_order' check (applies_to_code in ('appointment','store_order','both')),
  priority integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (calculation_type_code = 'percentage' and rate_percentage is not null and fixed_amount is null)
    or
    (calculation_type_code = 'fixed_amount' and fixed_amount is not null and rate_percentage is null)
  )
);

create table salon_v2.store_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  branch_id uuid not null references salon_v2.branches(id) on delete restrict,
  customer_id uuid references salon_v2.customers(id) on delete set null,
  customer_name_snapshot text not null,
  customer_phone_snapshot text not null,
  delivery_type_code text not null check (delivery_type_code in ('pickup','delivery')),
  delivery_address_json jsonb check (delivery_address_json is null or jsonb_typeof(delivery_address_json) = 'object'),
  order_status_code text not null default 'pending' check (order_status_code in ('pending','confirmed','processing','ready','out_for_delivery','completed','cancelled','refunded')),
  payment_status_code text not null default 'unpaid' check (payment_status_code in ('unpaid','pending','partially_paid','paid','refunded','partially_refunded')),
  payment_method_code text check (payment_method_code is null or payment_method_code in ('cash','cash_on_delivery','upi','card','bank_transfer','wallet','other')),
  subtotal_amount numeric(12,2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  fee_amount numeric(12,2) not null default 0 check (fee_amount >= 0),
  total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  balance_amount numeric(12,2) generated always as (greatest(total_amount - paid_amount, 0)) stored,
  tax_details_json jsonb not null default '[]'::jsonb check (jsonb_typeof(tax_details_json) = 'array'),
  fee_details_json jsonb not null default '[]'::jsonb check (jsonb_typeof(fee_details_json) = 'array'),
  customer_notes text,
  internal_notes text,
  inventory_deducted_at timestamptz,
  payment_collected_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_amount <= total_amount),
  check (total_amount = subtotal_amount - discount_amount + tax_amount + fee_amount),
  check (delivery_type_code = 'pickup' or delivery_address_json is not null)
);

create index store_orders_branch_time_idx on salon_v2.store_orders (branch_id, created_at desc);
create index store_orders_customer_idx on salon_v2.store_orders (customer_id, created_at desc);

create table salon_v2.store_order_items (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null references salon_v2.store_orders(id) on delete cascade,
  store_product_id uuid references salon_v2.store_products(id) on delete set null,
  product_name_snapshot text not null,
  product_image_url_snapshot text,
  sku_snapshot text,
  unit_price_amount numeric(12,2) not null check (unit_price_amount >= 0),
  quantity integer not null check (quantity > 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  line_total_amount numeric(12,2) not null check (line_total_amount >= 0)
);

create table salon_v2.store_order_payments (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null references salon_v2.store_orders(id) on delete restrict,
  request_key uuid unique,
  transaction_type_code text not null default 'payment' check (transaction_type_code in ('payment','refund')),
  amount numeric(12,2) not null check (amount > 0),
  payment_method_code text not null check (payment_method_code in ('cash','cash_on_delivery','upi','card','bank_transfer','wallet','other')),
  payment_status_code text not null default 'completed' check (payment_status_code in ('pending','completed','failed','cancelled')),
  provider_reference text,
  receipt_image_url text,
  receipt_image_public_id text,
  paid_at timestamptz,
  recorded_by_user_profile_id uuid references salon_v2.user_profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  check ((payment_status_code = 'completed' and paid_at is not null) or payment_status_code <> 'completed')
);



grant all privileges on all tables in schema salon_v2 to service_role;
grant all privileges on all sequences in schema salon_v2 to service_role;
grant execute on all functions in schema salon_v2 to service_role;

commit;
