-- ====================================================================
-- SALONIQ CRM: STYLES SHOWCASE THREE UPLOAD FORMATS MIGRATION
-- ====================================================================
-- Safe, idempotent, non-destructive migration.
-- 1. Adds video_url text column if not already present.
-- 2. Updates image_mode check constraint to allow ('single', 'before_after', 'video').
-- Note: Do NOT execute on production without separate explicit authorization.

begin;

-- 1. Ensure video_url column exists
alter table public.styles_showcase
  add column if not exists video_url text;

-- 2. Update image_mode check constraint to support the 3 upload formats:
--    'single'       -> Single Style Photo
--    'before_after' -> Before & After Transformation
--    'video'        -> Video Showcase with Thumbnail + YouTube Video
alter table public.styles_showcase
  drop constraint if exists styles_showcase_image_mode_check;

alter table public.styles_showcase
  add constraint styles_showcase_image_mode_check
  check (image_mode in ('single', 'before_after', 'video'));

-- 3. Document columns
comment on column public.styles_showcase.image_mode is
  'Style presentation format: single (one photo), before_after (comparison slider), or video (video showcase with thumbnail)';

comment on column public.styles_showcase.video_url is
  'YouTube video URL (Shorts, standard watch, or youtu.be) for Video Showcase format';

commit;
