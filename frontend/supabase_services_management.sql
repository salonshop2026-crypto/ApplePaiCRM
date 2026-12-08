-- ==============================================================================
-- SALONIQ: Services Management & Public Catalogue Connection Migration
-- Safe & Additive. Does NOT drop or reset any existing tables or records.
-- ==============================================================================

-- 1. Additive columns on existing public.services table
alter table if exists public.services
  add column if not exists is_featured boolean not null default false,
  add column if not exists display_order integer not null default 0,
  add column if not exists badge text;

-- 2. Ensure public read policy for active services on public website
do $$ begin
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'public' 
      and tablename = 'services' 
      and policyname = 'public_read_services'
  ) then
    create policy public_read_services on public.services 
      for select to anon 
      using (is_active = true);
  end if;
end $$;

-- 3. Ensure storage bucket 'services' exists for service images
insert into storage.buckets (id, name, public)
values ('services', 'services', true)
on conflict (id) do update set public = true;

-- 4. Storage Policies: Public can view images; Authenticated staff/admins can upload
do $$ begin
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' 
      and tablename = 'objects' 
      and policyname = 'public_read_services_bucket'
  ) then
    create policy public_read_services_bucket on storage.objects 
      for select to public 
      using (bucket_id = 'services');
  end if;

  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' 
      and tablename = 'objects' 
      and policyname = 'authenticated_upload_services_bucket'
  ) then
    create policy authenticated_upload_services_bucket on storage.objects 
      for insert to authenticated 
      with check (bucket_id = 'services');
  end if;

  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' 
      and tablename = 'objects' 
      and policyname = 'authenticated_update_services_bucket'
  ) then
    create policy authenticated_update_services_bucket on storage.objects 
      for update to authenticated 
      using (bucket_id = 'services');
  end if;

  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' 
      and tablename = 'objects' 
      and policyname = 'authenticated_delete_services_bucket'
  ) then
    create policy authenticated_delete_services_bucket on storage.objects 
      for delete to authenticated 
      using (bucket_id = 'services');
  end if;
end $$;
