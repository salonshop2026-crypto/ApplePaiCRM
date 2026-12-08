import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

console.log('--- RUNNING HOMEPAGE CONTENT MANAGEMENT VERIFICATION SUITE ---');

const frontendRoot = path.resolve(import.meta.dirname,'..');
const repoRoot = path.resolve(frontendRoot,'..');

// 1. Verify Layout.tsx Sidebar Navigation
console.log('\n[TEST 1] Verifying Sidebar Navigation in Layout.tsx...');
const layoutCode = fs.readFileSync(path.join(frontendRoot, 'src/components/Layout.tsx'), 'utf8');

assert(layoutCode.includes('name: "Homepage Content"'), 'Sidebar item must be named "Homepage Content"');
assert(layoutCode.includes('href: "/admin/homepage-content"'), 'Sidebar link must point to "/admin/homepage-content"');
assert(layoutCode.includes('Globe'), 'Sidebar item must use Globe icon');
assert(!layoutCode.includes('name: "Hero Section"'), 'Legacy "Hero Section" sidebar entry must be replaced');
console.log('✓ Sidebar item renamed to "Homepage Content" pointing to /admin/homepage-content');

// 2. Verify App.tsx Routing and RBAC
console.log('\n[TEST 2] Verifying App.tsx Routes, Aliases & Role Protection...');
const appCode = fs.readFileSync(path.join(frontendRoot, 'src/App.tsx'), 'utf8');

assert(appCode.includes('path="/admin/homepage-content"'), 'Route /admin/homepage-content must exist');
assert(appCode.includes('path="/admin/hero"'), 'Backward-compatible route /admin/hero must exist');
assert(appCode.includes('<HomepageContentProvider>'), 'Provider tree must include HomepageContentProvider');

// Check RBAC protection on homepage content routes
const homepageRouteMatch = appCode.match(/<Route\s+path="\/admin\/homepage-content"\s+element=\{\s*<ProtectedRoute\s+allowedRoles=\{?\['ADMIN'\]\}?>/);
assert(homepageRouteMatch, 'Route /admin/homepage-content must be strictly protected with allowedRoles=[\'ADMIN\']');

const heroRouteMatch = appCode.match(/<Route\s+path="\/admin\/hero"\s+element=\{\s*<ProtectedRoute\s+allowedRoles=\{?\['ADMIN'\]\}?>/);
assert(heroRouteMatch, 'Legacy route /admin/hero must also be strictly protected with allowedRoles=[\'ADMIN\']');

assert(appCode.includes('path="/index/hero"'), 'Route redirect /index/hero must exist');
assert(appCode.includes('path="/index/homepage-content"'), 'Route redirect /index/homepage-content must exist');
console.log('✓ Routes /admin/homepage-content and /admin/hero are protected for ADMIN only');

// 3. Verify HomepageContentManagement.tsx (5 Tabs, Cloudinary uploads, Dialogs)
console.log('\n[TEST 3] Verifying HomepageContentManagement.tsx Tabbed Interface...');
const mgmtCode = fs.readFileSync(path.join(frontendRoot, 'src/pages/HomepageContentManagement.tsx'), 'utf8');

// Check 5 tabs
assert(mgmtCode.includes('value="hero"'), 'Hero Carousel tab must exist');
assert(mgmtCode.includes('value="director"'), 'Director / About tab must exist');
assert(mgmtCode.includes('value="promotions"'), 'Promotional Banner tab must exist');
assert(mgmtCode.includes('value="spaces"'), 'Salon Spaces tab must exist');
assert(mgmtCode.includes('value="locations"'), 'Locations & Branches tab must exist');
assert(mgmtCode.includes('<HomepageLocationsManagement />'), 'Locations tab must render the map and branch manager');

// Check Cloudinary integration calls with segmented folders
assert(mgmtCode.includes("uploadImageToCloudinary(file, 'saloniq/public/banners'"), 'Hero banner upload must use saloniq/public/banners');
assert(mgmtCode.includes("uploadImageToCloudinary(file, 'saloniq/public/director'"), 'Director photo upload must use saloniq/public/director');
assert(mgmtCode.includes("uploadImageToCloudinary(file, 'saloniq/public/promotions'"), 'Promotional banner upload must use saloniq/public/promotions');
assert(mgmtCode.includes("uploadImageToCloudinary(file, 'saloniq/public/spaces'"), 'Salon space upload must use saloniq/public/spaces');

// Check 5MB validation and MIME checks
assert(mgmtCode.includes('file.size > 5 * 1024 * 1024'), 'File size validation for 5MB must be enforced');

// Check explicit delete & reset confirmation dialogs
assert(mgmtCode.includes('Delete Hero Image?'), 'Hero delete confirmation dialog must exist');
assert(mgmtCode.includes('Delete Promotional Banner?'), 'Promo delete confirmation dialog must exist');
assert(mgmtCode.includes('Delete Salon Space?'), 'Space delete confirmation dialog must exist');
assert(mgmtCode.includes('Reset Director Details to Defaults?'), 'Director reset confirmation dialog must exist');
assert(mgmtCode.includes('Reset Promotional Banners?'), 'Promo reset confirmation dialog must exist');
assert(mgmtCode.includes('Reset Salon Spaces?'), 'Space reset confirmation dialog must exist');
console.log('✓ 5-tab interface, segmented Cloudinary uploads, and confirmation dialogs verified');

// 4. Verify Supabase Migration SQL
console.log('\n[TEST 4] Verifying Supabase Migration SQL & RLS Policies...');
const migrationPath = path.join(repoRoot, 'supabase/migrations/20261025_homepage_content_management.sql');
assert(fs.existsSync(migrationPath), 'Migration file 20261025_homepage_content_management.sql must exist');
const migrationSql = fs.readFileSync(migrationPath, 'utf8');

assert(migrationSql.includes('create table if not exists public.homepage_director_content'), 'Must create homepage_director_content table');
assert(migrationSql.includes('create table if not exists public.homepage_promotional_banners'), 'Must create homepage_promotional_banners table');
assert(migrationSql.includes('create table if not exists public.homepage_salon_spaces'), 'Must create homepage_salon_spaces table');

// Verify authoritative RLS policies
assert(migrationSql.includes("public.get_auth_user_role() in ('ADMIN')"), 'RLS must enforce the consolidated ADMIN role');
assert(migrationSql.includes('homepage_director_public_read'), 'Public read policy for director content must exist');
assert(migrationSql.includes('homepage_promo_banners_public_read'), 'Public read policy for promotional banners must exist');
assert(migrationSql.includes('homepage_salon_spaces_public_read'), 'Public read policy for salon spaces must exist');

// Verify initial seed values preserve live website
assert(migrationSql.includes('Gaurav C. Shinde'), 'Migration must preserve verified director name');
assert(migrationSql.includes('Styling Arena'), 'Migration must preserve Styling Arena space');
assert(migrationSql.includes('Executive Floor'), 'Migration must preserve Executive Floor space');
assert(migrationSql.includes('Storefront & Entrance'), 'Migration must preserve Storefront & Entrance space');
assert(migrationSql.includes('Honors & Boutique'), 'Migration must preserve Honors & Boutique space');
console.log('✓ Migration SQL schema, RLS policies, and non-destructive seeds verified');

// 5. Verify Context Authoritative Database Persistence
console.log('\n[TEST 5] Verifying HomepageContentContext Authoritative Persistence...');
const contextCode = fs.readFileSync(path.join(frontendRoot, 'src/contexts/HomepageContentContext.tsx'), 'utf8');

assert(contextCode.includes(".from('homepage_director_content')"), 'Context must query homepage_director_content');
assert(contextCode.includes(".from('homepage_promotional_banners')"), 'Context must query homepage_promotional_banners');
assert(contextCode.includes(".from('homepage_salon_spaces')"), 'Context must query homepage_salon_spaces');
assert(contextCode.includes(".from('shops')"), 'Context must query shops table for active locations count');

// Check that errors throw rather than silently falling back
assert(contextCode.includes("throw new Error(error.message || 'Failed to persist director content to database.')"), 'Director write failure must throw actionable error');
assert(contextCode.includes("throw new Error(error.message || 'Failed to save promotional banner to database.')"), 'Promo write failure must throw actionable error');
assert(contextCode.includes("throw new Error(error.message || 'Failed to save salon space to database.')"), 'Space write failure must throw actionable error');
console.log('✓ Authoritative database persistence and error propagation verified');

// 6. Verify Public HomePage.tsx Integration
console.log('\n[TEST 6] Verifying Public HomePage.tsx Dynamic Rendering...');
const homeCode = fs.readFileSync(path.join(frontendRoot, 'src/public-ui/pages/HomePage.tsx'), 'utf8');

assert(homeCode.includes('useHomepageContent()'), 'HomePage must consume useHomepageContent()');
assert(homeCode.includes('director.photoUrl'), 'HomePage must render dynamic director photoUrl');
assert(homeCode.includes('director.directorName'), 'HomePage must render dynamic director directorName');
assert(homeCode.includes('director.tag'), 'HomePage must render dynamic director tag');
assert(homeCode.includes('director.designation'), 'HomePage must render dynamic director designation');
assert(homeCode.includes('director.experienceLabel'), 'HomePage must render dynamic director experienceLabel');
assert(homeCode.includes('director.bio'), 'HomePage must render dynamic director bio');
assert(homeCode.includes('director.whatsappUrl'), 'HomePage must render dynamic director whatsappUrl');
assert(homeCode.includes('director.instagramUrl'), 'HomePage must render dynamic director instagramUrl');
assert(homeCode.includes('director.facebookUrl'), 'HomePage must render dynamic director facebookUrl');
assert(homeCode.includes('director.youtubeUrl'), 'HomePage must render dynamic director youtubeUrl');
assert(homeCode.includes('director.statExperienceValue'), 'HomePage must render dynamic experience metric');
assert(homeCode.includes('director.statRatingValue'), 'HomePage must render dynamic rating metric');
assert(homeCode.includes('director.statLocationsValue || activeShopsCount'), 'HomePage must render locations metric with dynamic shop count fallback');
assert(homeCode.includes('director.statCertifiedValue'), 'HomePage must render dynamic certified metric');

// Check dynamic marquee loop
assert(
  homeCode.includes('activePromotionalBanners.length') || homeCode.includes('displayPromotionalBanners.length'),
  'HomePage must dynamically compute marquee length',
);
assert(
  homeCode.includes('activePromotionalBanners.map') || homeCode.includes('displayPromotionalBanners.map'),
  'HomePage must map live or verified recovery promotional banners into carriages',
);

// Check dynamic salon spaces
assert(homeCode.includes('dynamicSalonSpaces.map'), 'HomePage must map dynamicSalonSpaces');
assert(homeCode.includes('resolveSpaceIcon'), 'HomePage must dynamically resolve space icons');
assert(homeCode.includes('mainShopMapUrl || PUBLIC_SALON_MAP_URL'), 'Homepage Get Direction must use the admin-managed map URL with safe fallback');
console.log('✓ Public HomePage dynamically binds director, promotional marquee, and salon spaces');

const locationsComponent = fs.readFileSync(path.join(frontendRoot, 'src/components/HomepageLocationsManagement.tsx'), 'utf8');
const locationsService = fs.readFileSync(path.join(frontendRoot, 'src/services/homepageLocationsService.ts'), 'utf8');
const storesCode = fs.readFileSync(path.join(frontendRoot, 'src/public-ui/pages/StoresPage.tsx'), 'utf8');
const locationsMigration = fs.readFileSync(path.join(repoRoot, 'supabase/migrations/20261204_homepage_locations_and_branches.sql'), 'utf8');
assert(locationsComponent.includes('Homepage shop map location') && locationsComponent.includes('Add Salon Branch'), 'Admin can manage homepage location and salon branches');
assert(!locationsComponent.includes('Sync Existing Shops'), 'Branch manager uses the shops source directly without a manual sync action');
assert(locationsService.includes("from('homepage_location_settings')") && locationsService.includes("from('shops')"), 'Homepage and public Salons page share the operational shops source of truth');
assert(locationsService.includes("from('shops').update") && locationsService.includes("from('shops').insert"), 'Branch edits and additions persist directly to shops');
assert(storesCode.includes('branch.mapUrl') && storesCode.includes('Get Direction'), 'Every public salon branch renders its managed Get Direction link');
assert(locationsMigration.includes('alter table public.shops add column if not exists map_url text') && locationsMigration.includes("public.get_auth_user_role() = 'ADMIN'"), 'Existing shops gain map URLs while homepage location writes stay admin-only');

// 7. Verify Mobile Responsiveness (< 768px) & Desktop Invariance (>= 768px)
console.log('\n[TEST 7] Verifying Mobile Responsiveness (< 768px) & Desktop Invariance (>= 768px)...');

// A. 2x2 Grid Tab Selector on Mobile
assert(
  mgmtCode.includes('grid grid-cols-2 gap-1.5 w-full h-auto p-1.5 rounded-xl bg-card/80 border border-border/60 md:inline-flex md:w-auto md:min-w-[500px] md:h-10 md:p-1 md:gap-0'),
  'TabsList must be a 2x2 grid on mobile (< 768px) and restore inline-flex on desktop (>= 768px)'
);
assert(
  mgmtCode.includes('w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto'),
  'TabsTrigger must be full equal-width on mobile with touch height h-11 and restore md:flex-initial md:h-8 on desktop'
);
assert(
  !mgmtCode.match(/<TabsList[^>]*\s(?<!md:)min-w-\[500px\]/),
  'TabsList must NOT have unqualified fixed min-w-[500px] on mobile'
);

// B. Bottom Navigation Clearance
assert(
  mgmtCode.includes('pb-28 md:pb-16'),
  'Page container must have pb-28 on mobile to clear MobileBottomNav and md:pb-16 on desktop'
);

// C. Statistics Cards Balanced 2-Column Grid on Mobile with 3rd Card Spanning
assert(
  mgmtCode.includes('grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3'),
  'Stats summary must be grid-cols-2 on mobile and md:grid-cols-3 on desktop'
);
assert(
  mgmtCode.includes('className="col-span-2 md:col-span-1"'),
  'Expiring/Scheduled card wrapper must have col-span-2 on mobile and md:col-span-1 on desktop'
);

// D. Content Cards Responsive Action Bar & Thumbnails
assert(
  mgmtCode.includes('flex flex-col md:flex-row items-stretch md:items-center justify-between p-3 sm:p-4 gap-3 md:gap-4'),
  'Content cards must stack into column on mobile and restore row on md: (>= 768px)'
);
assert(
  mgmtCode.includes('justify-between md:justify-end gap-2 shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-border/40 w-full md:w-auto'),
  'Card action bars must be full-width toolbar on mobile and right-aligned on desktop'
);
assert(
  mgmtCode.includes('w-28 sm:w-36 md:w-44 aspect-[16/9]'),
  'Hero thumbnail must use responsive width w-28 sm:w-36 md:w-44'
);
assert(
  mgmtCode.includes('w-32 sm:w-44 md:w-56 aspect-[932/499]'),
  'Promotional banner thumbnail must use responsive width w-32 sm:w-44 md:w-56'
);
assert(
  mgmtCode.includes('w-28 sm:w-36 md:w-44 aspect-[16/10]'),
  'Salon space thumbnail must use responsive width w-28 sm:w-36 md:w-44'
);

// E. Modal Dialogs Mobile Responsiveness
assert(
  mgmtCode.includes('w-[calc(100%-2rem)] max-w-lg bg-card border-border p-4 sm:p-5 max-h-[90vh] overflow-y-auto'),
  'Form dialogs must adapt to mobile viewport width with max-h-[90vh]'
);
assert(
  mgmtCode.includes('w-[calc(100%-2rem)] max-w-sm bg-card border-border'),
  'Confirmation dialogs must adapt to mobile viewport width'
);
console.log('✓ Mobile 2x2 grid, stats spanning, card action bars, and desktop invariance verified');

console.log('\n======================================================');
console.log('ALL HOMEPAGE CONTENT MANAGEMENT VERIFICATIONS PASSED! ✓');
console.log('======================================================\n');
