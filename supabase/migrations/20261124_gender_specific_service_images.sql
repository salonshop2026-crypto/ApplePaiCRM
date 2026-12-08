-- Keep one service's pricing and booking identity while allowing independent
-- Men and Women photos when the service is offered to both.
begin;

alter table public.services
  add column if not exists photo_url_men text,
  add column if not exists photo_url_women text;

-- Existing photo_url stays intact. It remains the Men fallback for historical
-- Unisex records; Women get a separate photo only when one is uploaded.
notify pgrst, 'reload schema';
commit;
