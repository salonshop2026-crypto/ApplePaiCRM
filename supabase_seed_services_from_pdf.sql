-- ==============================================================================
-- SALONIQ CRM: Reconciled Service Catalog Migration Script
-- Grounded strictly in source document: Tanmay Surse Hair.pdf
-- Non-destructive: Uses soft-deactivation (is_active = false)
-- Preserves all foreign key references and historical appointment tallies
-- Prerequisite: apply 20261023_public_catalog_shop_and_service_pricing.sql and
-- explicitly configure app_settings.public_catalog_shop_id after verifying the
-- intended active Admin profile/shop relationship. This script fails closed otherwise.
-- ==============================================================================

DO $$
DECLARE
    target_shop_id BIGINT;
BEGIN
    target_shop_id := public.resolve_public_catalog_shop_id();
    RAISE NOTICE 'Starting non-destructive service catalog migration for shop_id = %', target_shop_id;

    -- 2. Insert or Upsert all 37 reconciled services from Tanmay Surse Hair.pdf
    -- --------------------------------------------------------------------------
    -- A. Hair Essential (Hair Cut, Wash & Styling)
    -- --------------------------------------------------------------------------
    INSERT INTO public.services (
        shop_id, service_name, category, total_price, duration_minutes,
        gender_applicable, is_active, is_featured, display_order, badge, description, photo_url, updated_at
    ) VALUES
    (
        target_shop_id, 'Men (Dry hair Cut)', 'Hair Cut', 130, 30,
        'MALE', true, true, 1, 'Popular',
        'Precision dry haircut and clean styling.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754427/saloniq/public/general/gen_1503951914875-4.jpg', NOW()
    ),
    (
        target_shop_id, '(Wash Hair Cut)', 'Hair Cut', 180, 40,
        'MALE', true, true, 2, 'Essential',
        'Haircut accompanied with scalp shampoo cleanse and blow dry finish.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754428/saloniq/public/general/gen_1506794778202-c.jpg', NOW()
    ),
    (
        target_shop_id, 'Styleist Haircut', 'Hair Cut', 600, 45,
        'UNISEX', true, true, 3, 'Popular',
        'Senior stylist consultation, personalized precision cut and styling.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754430/saloniq/public/general/gen_1519085360753-a.jpg', NOW()
    ),
    (
        target_shop_id, 'Child Boys', 'Hair Cut', 130, 20,
        'MALE', true, false, 4, NULL,
        'Gentle, modern haircut tailored for young boys.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754432/saloniq/public/general/gen_1500648767791-0.jpg', NOW()
    ),
    (
        target_shop_id, 'Child Girls', 'Hair Cut', 150, 25,
        'FEMALE', true, false, 5, NULL,
        'Gentle trim, detangling and sweet styling for young girls.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Men Shampoo', 'Hair Wash', 50, 15,
        'MALE', true, false, 6, NULL,
        'Invigorating scalp shampoo cleanse and wash.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754412/saloniq/public/general/gen_1582095133179-b.jpg', NOW()
    ),
    (
        target_shop_id, 'Conditioning', 'Hair Wash', 80, 15,
        'UNISEX', true, false, 7, NULL,
        'Deep hydrating conditioning treatment (₹80 to ₹150 depending on hair length).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754412/saloniq/public/general/gen_1582095133179-b.jpg', NOW()
    ),
    (
        target_shop_id, 'Hair Styling (Ironing)', 'Hair Styling', 300, 30,
        'UNISEX', true, true, 8, 'Popular',
        'Thermal flat-iron smoothing and polished styling for events.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Blow Dry', 'Hair Styling', 50, 15,
        'UNISEX', true, false, 9, NULL,
        'Quick volumizing blow dry and bounce finish.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- B. Shaving & Beard Grooming
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Shaving', 'Beard & Shave', 100, 20,
        'MALE', true, true, 10, 'Essential',
        'Traditional wet razor shave with warm lather and soothing balm.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754430/saloniq/public/general/gen_1519085360753-a.jpg', NOW()
    ),
    (
        target_shop_id, 'Treaming', 'Beard & Shave', 80, 15,
        'MALE', true, false, 11, NULL,
        'Precision clipper beard trimming and length leveling.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754428/saloniq/public/general/gen_1506794778202-c.jpg', NOW()
    ),
    (
        target_shop_id, 'Beard Shape', 'Beard & Shave', 120, 25,
        'MALE', true, true, 12, 'Popular',
        'Sharp razor edge contouring, cheek line and neckline definition.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754432/saloniq/public/general/gen_1500648767791-0.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- C. Head Massage (Including Hand & Back)
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Regular Oil Head Massage', 'Head Massage', 100, 20,
        'UNISEX', true, false, 13, 'Relax',
        'Herbal oil scalp massage including soothing hand and back acupressure.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754424/saloniq/public/general/gen_1544161515-4ab6.jpg', NOW()
    ),
    (
        target_shop_id, 'With Machine Single', 'Head Massage', 200, 30,
        'UNISEX', true, false, 14, 'Relax',
        'Vibrational machine scalp and muscle relief massage including hand and back.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754424/saloniq/public/general/gen_1544161515-4ab6.jpg', NOW()
    ),
    (
        target_shop_id, 'Hair Oil Massage Steam & Wash Double', 'Head Massage', 250, 40,
        'UNISEX', true, true, 15, 'Relax',
        'Herbal oil massage, warm steam towel ritual, hand and back relief, and double wash.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754424/saloniq/public/general/gen_1544161515-4ab6.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- D. Hair Treatment & Color
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Hair Color (Full Hair Coloring)', 'Colour', 300, 60,
        'UNISEX', true, true, 16, 'Trending',
        'Full head rich coloring starting ₹300 to ₹1,000 (depends on hair length & products brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754423/saloniq/public/general/gen_1519699047748-d.jpg', NOW()
    ),
    (
        target_shop_id, 'Highlights', 'Colour', 500, 90,
        'UNISEX', true, true, 17, 'Popular',
        'Dimensional foil/strip highlights (₹500 to ₹1,500 depending on volume & length).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754423/saloniq/public/general/gen_1519699047748-d.jpg', NOW()
    ),
    (
        target_shop_id, 'Hair Spa', 'Hair Spa', 700, 60,
        'UNISEX', true, true, 18, 'Relax',
        'Intense hair spa starting ₹700 to ₹1,500 (depends on hair length & products brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754424/saloniq/public/general/gen_1544161515-4ab6.jpg', NOW()
    ),
    (
        target_shop_id, 'Anti Dandruff Treatment', 'Hair Treatment', 1200, 45,
        'UNISEX', true, false, 19, NULL,
        'Flake-clearing clarifying therapy for itchy and dandruff-prone scalp.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754412/saloniq/public/general/gen_1582095133179-b.jpg', NOW()
    ),
    (
        target_shop_id, 'Anti Hair Fall', 'Hair Treatment', 1200, 45,
        'UNISEX', true, false, 20, NULL,
        'Strengthening follicle therapy designed to reduce hair breakage and thinning.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754412/saloniq/public/general/gen_1582095133179-b.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- E. Hair Textures (Smoothing, Straightening & Transformations)
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Smoothning', 'Hair Textures', 1000, 120,
        'UNISEX', true, true, 21, 'Trending',
        'Get silky smooth & almost straight hair (₹1,000 to ₹5,000 depends on length & brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Straightening', 'Hair Textures', 1000, 120,
        'UNISEX', true, false, 22, NULL,
        'For natural looking straight hair (₹1,000 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Rebonding', 'Hair Textures', 2500, 150,
        'UNISEX', true, false, 23, NULL,
        'For poky straight hair (₹2,500 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Perming', 'Hair Textures', 2000, 120,
        'UNISEX', true, false, 24, NULL,
        'Get long lasting defined curls (₹2,000 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754423/saloniq/public/general/gen_1519699047748-d.jpg', NOW()
    ),
    (
        target_shop_id, 'Keratin Treatment', 'Hair Textures', 2000, 120,
        'UNISEX', true, true, 25, 'Popular',
        'Natural smoothening hair therapy (₹2,000 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Botox Treatment', 'Hair Textures', 2000, 120,
        'UNISEX', true, false, 26, 'Trending',
        'Fiber-restorative deep hair botox (₹2,000 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),
    (
        target_shop_id, 'Nano Plastia Treatment', 'Hair Textures', 2000, 150,
        'UNISEX', true, false, 27, 'Popular',
        'Natural smooth & straight hair treatment (₹2,000 to ₹5,000 depends on length & product brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754410/saloniq/public/general/gen_1560869713-7d0a.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- F. Bleach
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Face', 'Bleach', 350, 20,
        'UNISEX', true, false, 28, NULL,
        'Face bleach with instant brightening formula (₹350 / ₹400).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Full Front/Full Back', 'Bleach', 400, 30,
        'UNISEX', true, false, 29, NULL,
        'Full front or full back skin bleach pack (₹400 / ₹500 / ₹600).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Half Front/Half Back', 'Bleach', 250, 20,
        'UNISEX', true, false, 30, NULL,
        'Targeted half front or half back bleach (₹250 / ₹300 / ₹350).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Full Hand', 'Bleach', 400, 30,
        'UNISEX', true, false, 31, NULL,
        'Full arm bleach de-tanning pack (₹400 / ₹500 / ₹600).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),

    -- --------------------------------------------------------------------------
    -- G. Clean Up & Skin Care
    -- --------------------------------------------------------------------------
    (
        target_shop_id, 'Basic Clean Up/ Face Massage', 'Skin & Facial', 350, 30,
        'UNISEX', true, false, 32, NULL,
        'Deep pore cleansing scrub and soothing facial massage.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'VLCC Massage', 'Skin & Facial', 400, 35,
        'UNISEX', true, false, 33, NULL,
        'Herbal acupressure facial massage with VLCC therapeutic formulation.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Tan Clear Tan Cleanup', 'Skin & Facial', 550, 40,
        'UNISEX', true, false, 34, NULL,
        'Active sun tan removal and brightening cleanup.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Oxylife Tan Cleanup', 'Skin & Facial', 700, 45,
        'UNISEX', true, true, 35, 'Popular',
        'Pure oxygen booster cleanup for intense skin radiance and glow.',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'D-TAN', 'Skin & Facial', 350, 30,
        'UNISEX', true, false, 36, NULL,
        'Express de-tan pack (₹350 to ₹500 depending on product & brand).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    ),
    (
        target_shop_id, 'Facial Starting', 'Skin & Facial', 800, 60,
        'UNISEX', true, true, 37, 'Essential',
        'Customized facial starting ₹800 to ₹7,000 (depends on selected brand e.g. O3+, Cheryl''s, Lotus).',
        'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754483/saloniq/public/general/gen_1632345031435-8.jpg', NOW()
    )
    ON CONFLICT (shop_id, service_name) DO UPDATE SET
        category = EXCLUDED.category,
        total_price = EXCLUDED.total_price,
        duration_minutes = EXCLUDED.duration_minutes,
        gender_applicable = EXCLUDED.gender_applicable,
        is_active = EXCLUDED.is_active,
        is_featured = EXCLUDED.is_featured,
        display_order = EXCLUDED.display_order,
        badge = EXCLUDED.badge,
        description = EXCLUDED.description,
        photo_url = EXCLUDED.photo_url,
        updated_at = NOW();

    -- Apply variable/tiered pricing metadata. Fixed-price rows retain schema defaults.
    UPDATE public.services s
    SET price_max = v.price_max,
        price_type = v.price_type,
        price_notes = v.price_notes,
        variants = v.variants,
        updated_at = NOW()
    FROM (VALUES
      ('Conditioning', 150::numeric, 'range', 'Depends on hair length (₹80 to ₹150)', null::jsonb),
      ('Hair Color (Full Hair Coloring)', 1000, 'starting', 'Starting ₹300 to ₹1,000 (Depends on length & products brand)', null),
      ('Highlights', 1500, 'range', '₹500 to ₹1,500 (Depends on strips/foils & length)', null),
      ('Hair Spa', 1500, 'starting', 'Starting ₹700 to ₹1,500 (Depends on length & products brand)', null),
      ('Smoothning', 5000, 'range', '₹1,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Straightening', 5000, 'range', '₹1,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Rebonding', 5000, 'range', '₹2,500 to ₹5,000 (Depends on length & product brand)', null),
      ('Perming', 5000, 'range', '₹2,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Keratin Treatment', 5000, 'range', '₹2,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Botox Treatment', 5000, 'range', '₹2,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Nano Plastia Treatment', 5000, 'range', '₹2,000 to ₹5,000 (Depends on length & product brand)', null),
      ('Face', 400, 'tiered', '₹350 / ₹400', '[{"name":"Regular Face Bleach","price":350},{"name":"Gold / Oxy Face Bleach","price":400}]'::jsonb),
      ('Full Front/Full Back', 600, 'tiered', '₹400 / ₹500 / ₹600', '[{"name":"Regular Tier","price":400},{"name":"Gold Tier","price":500},{"name":"Premium Tier","price":600}]'::jsonb),
      ('Half Front/Half Back', 350, 'tiered', '₹250 / ₹300 / ₹350', '[{"name":"Regular Tier","price":250},{"name":"Gold Tier","price":300},{"name":"Premium Tier","price":350}]'::jsonb),
      ('Full Hand', 600, 'tiered', '₹400 / ₹500 / ₹600', '[{"name":"Regular Tier","price":400},{"name":"Gold Tier","price":500},{"name":"Premium Tier","price":600}]'::jsonb),
      ('D-TAN', 500, 'range', '₹350 to ₹500 (Depend on product & brand)', null),
      ('Facial Starting', 7000, 'starting', 'Starting ₹800 to ₹7,000 (Depends on brand)', null)
    ) AS v(service_name, price_max, price_type, price_notes, variants)
    WHERE s.shop_id = target_shop_id AND s.service_name = v.service_name;

    -- Preserve historical rows and foreign keys, but hide obsolete services only in this shop.
    UPDATE public.services
    SET is_active = false, updated_at = NOW()
    WHERE shop_id = target_shop_id
      AND service_name NOT IN (
        'Men (Dry hair Cut)', '(Wash Hair Cut)', 'Styleist Haircut', 'Child Boys',
        'Child Girls', 'Men Shampoo', 'Conditioning', 'Hair Styling (Ironing)', 'Blow Dry',
        'Shaving', 'Treaming', 'Beard Shape', 'Regular Oil Head Massage',
        'With Machine Single', 'Hair Oil Massage Steam & Wash Double',
        'Hair Color (Full Hair Coloring)', 'Highlights', 'Hair Spa',
        'Anti Dandruff Treatment', 'Anti Hair Fall', 'Smoothning', 'Straightening',
        'Rebonding', 'Perming', 'Keratin Treatment', 'Botox Treatment',
        'Nano Plastia Treatment', 'Face', 'Full Front/Full Back',
        'Half Front/Half Back', 'Full Hand', 'Basic Clean Up/ Face Massage',
        'VLCC Massage', 'Tan Clear Tan Cleanup', 'Oxylife Tan Cleanup', 'D-TAN',
        'Facial Starting'
      );

    RAISE NOTICE 'Successfully seeded 37 reconciled services for shop_id = %', target_shop_id;
END $$;

-- Post-run validation (read-only). Both queries must return exactly one row with
-- catalog_count = 37 and zero duplicate rows. Rerun this script and verify the
-- results remain unchanged before approving production use.
select count(*) as catalog_count
from public.services
where shop_id = public.resolve_public_catalog_shop_id()
  and service_name in (
    'Men (Dry hair Cut)', '(Wash Hair Cut)', 'Styleist Haircut', 'Child Boys',
    'Child Girls', 'Men Shampoo', 'Conditioning', 'Hair Styling (Ironing)', 'Blow Dry',
    'Shaving', 'Treaming', 'Beard Shape', 'Regular Oil Head Massage',
    'With Machine Single', 'Hair Oil Massage Steam & Wash Double',
    'Hair Color (Full Hair Coloring)', 'Highlights', 'Hair Spa',
    'Anti Dandruff Treatment', 'Anti Hair Fall', 'Smoothning', 'Straightening',
    'Rebonding', 'Perming', 'Keratin Treatment', 'Botox Treatment',
    'Nano Plastia Treatment', 'Face', 'Full Front/Full Back',
    'Half Front/Half Back', 'Full Hand', 'Basic Clean Up/ Face Massage',
    'VLCC Massage', 'Tan Clear Tan Cleanup', 'Oxylife Tan Cleanup', 'D-TAN',
    'Facial Starting'
  );

select shop_id, service_name, count(*) as duplicate_count
from public.services
where shop_id = public.resolve_public_catalog_shop_id()
group by shop_id, service_name
having count(*) > 1;
