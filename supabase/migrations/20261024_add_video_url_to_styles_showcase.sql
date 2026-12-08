begin;

-- ====================================================================
-- SALONIQ CRM: ADD OPTIONAL VIDEO_URL TO STYLES SHOWCASE
-- ====================================================================
-- Safe, idempotent, non-destructive migration.
-- Adds optional video_url column to styles_showcase table without modifying
-- existing records, indexes, RLS policies, or customer saved posts.

alter table public.styles_showcase
  add column if not exists video_url text;

comment on column public.styles_showcase.video_url is
  'Optional YouTube Shorts or video URL for public style showcase item';

commit;
