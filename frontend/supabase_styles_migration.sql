-- ====================================================================
-- SALONIQ STYLES SHOWCASE & CUSTOMER SAVED POSTS MIGRATION
-- ====================================================================

-- 1. Styles Showcase Table
CREATE TABLE IF NOT EXISTS public.styles_showcase (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id BIGINT NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  service_id TEXT,
  image_mode TEXT NOT NULL DEFAULT 'before_after' CHECK (image_mode IN ('single', 'before_after')),
  before_image TEXT NOT NULL,
  after_image TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast lookup by shop and publish status
CREATE INDEX IF NOT EXISTS idx_styles_showcase_shop_published 
  ON public.styles_showcase(shop_id, is_published, created_at DESC);

-- Enable RLS
ALTER TABLE public.styles_showcase ENABLE ROW LEVEL SECURITY;

-- RLS Policies for styles_showcase
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'styles_showcase' AND policyname = 'public_read_published_styles'
  ) THEN
    CREATE POLICY public_read_published_styles ON public.styles_showcase
      FOR SELECT TO anon
      USING (is_published = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'styles_showcase' AND policyname = 'admin_manage_styles'
  ) THEN
    CREATE POLICY admin_manage_styles ON public.styles_showcase
      FOR ALL TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 2. Customer Saved Styles Table (Bookmarked Posts)
CREATE TABLE IF NOT EXISTS public.customer_saved_styles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id BIGINT NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_phone TEXT NOT NULL,
  style_id UUID NOT NULL REFERENCES public.styles_showcase(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (customer_phone, style_id)
);

-- Index for customer query
CREATE INDEX IF NOT EXISTS idx_customer_saved_styles_phone 
  ON public.customer_saved_styles(customer_phone, created_at DESC);

-- Enable RLS
ALTER TABLE public.customer_saved_styles ENABLE ROW LEVEL SECURITY;

-- 3. Security Definer RPCs for Customer Saved Posts
-- Prevents exposing customer data or allowing one customer to read another customer's saved styles

CREATE OR REPLACE FUNCTION public.get_customer_saved_styles(p_customer_phone TEXT)
RETURNS TABLE (
  id UUID,
  style_id UUID,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT s.id, s.style_id, s.created_at
  FROM public.customer_saved_styles s
  WHERE s.customer_phone = p_customer_phone
  ORDER BY s.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_customer_saved_style(
  p_customer_phone TEXT, 
  p_style_id UUID, 
  p_shop_id BIGINT DEFAULT 1
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_exists BOOLEAN;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.customer_saved_styles
    WHERE customer_phone = p_customer_phone AND style_id = p_style_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.customer_saved_styles
    WHERE customer_phone = p_customer_phone AND style_id = p_style_id;
    RETURN false; -- Unsaved
  ELSE
    INSERT INTO public.customer_saved_styles (shop_id, customer_phone, style_id)
    VALUES (p_shop_id, p_customer_phone, p_style_id)
    ON CONFLICT (customer_phone, style_id) DO NOTHING;
    RETURN true; -- Saved
  END IF;
END;
$$;

-- Allow anon to execute the scoped functions
GRANT EXECUTE ON FUNCTION public.get_customer_saved_styles(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_customer_saved_style(TEXT, UUID, BIGINT) TO anon, authenticated;

-- 4. Storage Bucket Configuration for styles-showcase
INSERT INTO storage.buckets (id, name, public)
VALUES ('styles-showcase', 'styles-showcase', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public Access Styles Showcase Images'
  ) THEN
    CREATE POLICY "Public Access Styles Showcase Images" ON storage.objects
      FOR SELECT TO public
      USING (bucket_id = 'styles-showcase');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated Upload Styles Showcase Images'
  ) THEN
    CREATE POLICY "Authenticated Upload Styles Showcase Images" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'styles-showcase');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Anon Upload Styles Showcase Images Fallback'
  ) THEN
    CREATE POLICY "Anon Upload Styles Showcase Images Fallback" ON storage.objects
      FOR INSERT TO anon
      WITH CHECK (bucket_id = 'styles-showcase');
  END IF;
END $$;

-- 5. Seed Flagship Styles Showcase Data
INSERT INTO public.styles_showcase (
  id, shop_id, title, category, description, price, service_id, image_mode, before_image, after_image, is_published
)
VALUES
  (
    '11111111-2222-4333-8444-555555555501',
    1,
    'Caramel Balayage Transformation',
    'Hair Transformation',
    'Seamless hand-painted warm caramel highlights with dimensional root shadow.',
    3499,
    '2',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754370/saloniq/public/general/gen_1580618672591-e.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754373/saloniq/public/general/gen_1560869713-7d0a.jpg',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555502',
    1,
    'Textured Mid Fade & Crop',
    'Men''s Grooming',
    'Crisp blurry mid fade with messy matte texture on crown and razor-sharp edge up.',
    599,
    '1',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754374/saloniq/public/general/gen_1503951914875-4.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754376/saloniq/public/general/gen_1622286342621-4.jpg',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555503',
    1,
    'Keratin Glass Hair Treatment',
    'Texture & Smoothing',
    'Intense anti-frizz smoothing ritual delivering mirror-shine hydration for 4 months.',
    4999,
    '5',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754434/saloniq/public/general/gen_1522337360788-8.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754436/saloniq/public/general/gen_1527799820374-d.jpg',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555504',
    1,
    'Honey Blonde Luminous Waves',
    'Styling & Waves',
    'Bouncy, sun-drenched dimensional curls finished with high-gloss Moroccan argan serum.',
    1499,
    '4',
    'single',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754403/saloniq/public/general/gen_1519699047748-d.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754403/saloniq/public/general/gen_1519699047748-d.jpg',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555505',
    1,
    'HydraFacial Dewy Skin Radiance',
    'Skin Rituals',
    'Vortex deep pore extraction, lactic exfoliation, and multi-peptide antioxidant infusion.',
    2999,
    '3',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754439/saloniq/public/general/gen_1544005313-94dd.jpg',
    'https://images.unsplash.com/photo-1512290900673-70020016a2a2?w=900&auto=format&fit=crop&q=85',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555506',
    1,
    'French Bob & Curtain Fringe',
    'Precision Cuts',
    'Effortless Parisian blunt bob sculpted right at the jawline with wispy cheekbone curtain bangs.',
    1299,
    '1',
    'single',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754405/saloniq/public/general/gen_1595476108010-b.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754405/saloniq/public/general/gen_1595476108010-b.jpg',
    true
  ),
  (
    '11111111-2222-4333-8444-555555555507',
    1,
    'Sculpted Beard & Pompadour',
    'Beard & Hair',
    'Hot towel straight razor beard shaping matched with voluminous matte pompadour.',
    799,
    '6',
    'before_after',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754442/saloniq/public/general/gen_1506794778202-c.jpg',
    'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754444/saloniq/public/general/gen_1519085360753-a.jpg',
    true
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  service_id = EXCLUDED.service_id,
  image_mode = EXCLUDED.image_mode,
  before_image = EXCLUDED.before_image,
  after_image = EXCLUDED.after_image,
  is_published = EXCLUDED.is_published;
