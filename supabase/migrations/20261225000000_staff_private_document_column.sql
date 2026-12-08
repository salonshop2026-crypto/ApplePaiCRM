begin;

-- The staff document trigger clears this field after moving any value into
-- staff_private_documents. Clean installs need the column even without uploads.
alter table public.staff_members add column if not exists private_doc_url text;

notify pgrst, 'reload schema';

commit;
