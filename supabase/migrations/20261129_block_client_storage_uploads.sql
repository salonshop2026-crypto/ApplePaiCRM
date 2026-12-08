-- Phase 1: salon media is uploaded to Cloudinary; browser users must not add
-- or overwrite objects in Supabase Storage. Existing objects remain readable
-- for migration and may still be removed through the Storage API afterward.
-- Apply after verifying the Cloudinary upload API in production.
-- Supabase administration/service_role bypasses RLS; keep that key server-only.
begin;

drop policy if exists gspirit_no_client_storage_insert on storage.objects;
create policy gspirit_no_client_storage_insert on storage.objects
  as restrictive for insert to anon, authenticated
  with check (false);

drop policy if exists gspirit_no_client_storage_update on storage.objects;
create policy gspirit_no_client_storage_update on storage.objects
  as restrictive for update to anon, authenticated
  using (false) with check (false);

commit;
