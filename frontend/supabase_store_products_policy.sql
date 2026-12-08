-- Migration: Update public read RLS policy for store_products
-- Allows public visitors to view published active and out-of-stock products, while keeping drafts private.

DO $$
BEGIN
  -- Drop existing policy if present
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' 
      AND tablename = 'store_products' 
      AND policyname = 'public_read_store_products'
  ) THEN
    DROP POLICY public_read_store_products ON public.store_products;
  END IF;

  -- Create updated policy
  CREATE POLICY public_read_store_products ON public.store_products
    FOR SELECT TO anon
    USING (status IN ('active', 'out_of_stock'));
END $$;
