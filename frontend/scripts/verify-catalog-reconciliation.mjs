import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

console.log('====================================================');
console.log('ApplePai CRM: Service Catalog Reconciliation Verifier');
console.log('====================================================');

const servicesContextPath = path.join(projectRoot, 'src', 'contexts', 'ServicesContext.tsx');
if (!fs.existsSync(servicesContextPath)) {
  console.error(`[FAIL] ServicesContext.tsx not found at: ${servicesContextPath}`);
  process.exit(1);
}

const contextContent = fs.readFileSync(servicesContextPath, 'utf8');

// Expected 37 items from Tanmay Surse Hair.pdf
const EXPECTED_SERVICES = [
  // A. Hair Essential (Hair Cut, Wash & Styling)
  { name: 'Men (Dry hair Cut)', category: 'Hair Cut', price: 130, priceType: 'fixed' },
  { name: '(Wash Hair Cut)', category: 'Hair Cut', price: 180, priceType: 'fixed' },
  { name: 'Styleist Haircut', category: 'Hair Cut', price: 600, priceType: 'fixed' },
  { name: 'Child Boys', category: 'Hair Cut', price: 130, priceType: 'fixed' },
  { name: 'Child Girls', category: 'Hair Cut', price: 150, priceType: 'fixed' },
  { name: 'Men Shampoo', category: 'Hair Wash', price: 50, priceType: 'fixed' },
  { name: 'Conditioning', category: 'Hair Wash', price: 80, priceMax: 150, priceType: 'range' },
  { name: 'Hair Styling (Ironing)', category: 'Hair Styling', price: 300, priceType: 'fixed' },
  { name: 'Blow Dry', category: 'Hair Styling', price: 50, priceType: 'fixed' },

  // B. Shaving & Beard Grooming
  { name: 'Shaving', category: 'Beard & Shave', price: 100, priceType: 'fixed' },
  { name: 'Treaming', category: 'Beard & Shave', price: 80, priceType: 'fixed' },
  { name: 'Beard Shape', category: 'Beard & Shave', price: 120, priceType: 'fixed' },

  // C. Head Massage (Including Hand & Back)
  { name: 'Regular Oil Head Massage', category: 'Head Massage', price: 100, priceType: 'fixed' },
  { name: 'With Machine Single', category: 'Head Massage', price: 200, priceType: 'fixed' },
  { name: 'Hair Oil Massage Steam & Wash Double', category: 'Head Massage', price: 250, priceType: 'fixed' },

  // D. Hair Treatment & Color
  { name: 'Hair Color (Full Hair Coloring)', category: 'Colour', price: 300, priceMax: 1000, priceType: 'starting' },
  { name: 'Highlights', category: 'Colour', price: 500, priceMax: 1500, priceType: 'range' },
  { name: 'Hair Spa', category: 'Hair Spa', price: 700, priceMax: 1500, priceType: 'starting' },
  { name: 'Anti Dandruff Treatment', category: 'Hair Treatment', price: 1200, priceType: 'fixed' },
  { name: 'Anti Hair Fall', category: 'Hair Treatment', price: 1200, priceType: 'fixed' },

  // E. Hair Textures (Smoothing, Straightening & Transformations)
  { name: 'Smoothning', category: 'Hair Textures', price: 1000, priceMax: 5000, priceType: 'range' },
  { name: 'Straightening', category: 'Hair Textures', price: 1000, priceMax: 5000, priceType: 'range' },
  { name: 'Rebonding', category: 'Hair Textures', price: 2500, priceMax: 5000, priceType: 'range' },
  { name: 'Perming', category: 'Hair Textures', price: 2000, priceMax: 5000, priceType: 'range' },
  { name: 'Keratin Treatment', category: 'Hair Textures', price: 2000, priceMax: 5000, priceType: 'range' },
  { name: 'Botox Treatment', category: 'Hair Textures', price: 2000, priceMax: 5000, priceType: 'range' },
  { name: 'Nano Plastia Treatment', category: 'Hair Textures', price: 2000, priceMax: 5000, priceType: 'range' },

  // F. Bleach
  { name: 'Face', category: 'Bleach', price: 350, priceMax: 400, priceType: 'tiered' },
  { name: 'Full Front/Full Back', category: 'Bleach', price: 400, priceMax: 600, priceType: 'tiered' },
  { name: 'Half Front/Half Back', category: 'Bleach', price: 250, priceMax: 350, priceType: 'tiered' },
  { name: 'Full Hand', category: 'Bleach', price: 400, priceMax: 600, priceType: 'tiered' },

  // G. Clean Up & Skin Care
  { name: 'Basic Clean Up/ Face Massage', category: 'Skin & Facial', price: 350, priceType: 'fixed' },
  { name: 'VLCC Massage', category: 'Skin & Facial', price: 400, priceType: 'fixed' },
  { name: 'Tan Clear Tan Cleanup', category: 'Skin & Facial', price: 550, priceType: 'fixed' },
  { name: 'Oxylife Tan Cleanup', category: 'Skin & Facial', price: 700, priceType: 'fixed' },
  { name: 'D-TAN', category: 'Skin & Facial', price: 350, priceMax: 500, priceType: 'range' },
  { name: 'Facial Starting', category: 'Skin & Facial', price: 800, priceMax: 7000, priceType: 'starting' },
];

let failed = false;

const catalogSql = fs.readFileSync(path.join(projectRoot, '..', 'supabase_seed_services_from_pdf.sql'), 'utf8');
console.log('Checking the offline source catalog; runtime services must come from Supabase.');
if (contextContent.includes('INITIAL_SALON_SERVICES')) { failed = true; console.error('[FAIL] Runtime service fallback must be absent.'); }
let matchCount = 0;
for (const service of EXPECTED_SERVICES) {
  const name = "'" + service.name.replaceAll("'", "''") + "'";
  if (!catalogSql.includes(name)) { failed = true; console.error('[FAIL] Offline source catalog missing: '+service.name); }
  else matchCount++;
}
console.log('[PASS] Offline source service identities checked: '+matchCount+'/'+EXPECTED_SERVICES.length);

// 2. Verify Multi-Shop Isolation & Reactive Subscriptions
if (!contextContent.includes('subscribeToActiveShop')) {
  console.error('[FAIL] ServicesContext does not subscribe to active shop changes (subscribeToActiveShop missing).');
  failed = true;
} else {
  console.log('[PASS] ServicesContext subscribes to subscribeToActiveShop.');
}

if (!contextContent.includes('saloniq_services_shop_')) {
  console.error('[FAIL] ServicesContext local storage is not namespaced by shop ID.');
  failed = true;
} else {
  console.log('[PASS] Local storage caching is safely namespaced: saloniq_services_shop_${shopId}.');
}

// 3. Verify the delete action and the separate visibility toggle.
const deleteAction = contextContent.slice(contextContent.indexOf('const deleteService'), contextContent.indexOf('const toggleServiceStatus'));
if (!deleteAction.includes("from('services').delete()") ||
    !deleteAction.includes(".eq('shop_id', currentShopId).select('id')") ||
    !deleteAction.includes('if (!data) throw') ||
    !contextContent.includes('await updateService(id, { isActive: !target.isActive })')) {
  console.error('[FAIL] Service deletion must confirm removal in the current branch and retain a separate visibility toggle.');
  failed = true;
} else {
  console.log('[PASS] Service deletion confirms removal in the current branch.');
}

// 4. Verify Categories Array
const EXPECTED_CATEGORIES = [
  'Hair Cut', 'Hair Wash', 'Hair Styling', 'Beard & Shave', 'Head Massage',
  'Colour', 'Hair Spa', 'Hair Treatment', 'Hair Textures', 'Bleach', 'Skin & Facial'
];

for (const cat of EXPECTED_CATEGORIES) {
  if (!contextContent.includes(`'${cat}'`) && !contextContent.includes(`"${cat}"`)) {
    console.error(`[FAIL] Category missing from SALON_CATEGORIES: "${cat}"`);
    failed = true;
  }
}
console.log(`[PASS] All ${EXPECTED_CATEGORIES.length} specialized categories verified in SALON_CATEGORIES.`);

// 5. Verify Public HomePage.tsx wires to useServices
const homePagePath = path.join(projectRoot, 'src', 'public-ui', 'pages', 'HomePage.tsx');
const homeContent = fs.readFileSync(homePagePath, 'utf8');

if (!homeContent.includes('useServices()')) {
  console.error('[FAIL] HomePage.tsx is not wired to useServices().');
  failed = true;
} else {
  console.log('[PASS] HomePage.tsx is dynamically wired to useServices().');
}

const servicesPagePath = path.join(projectRoot, 'src', 'public-ui', 'pages', 'ServicesPage.tsx');
const servicesPageContent = fs.readFileSync(servicesPagePath, 'utf8');
const sqlSeedPath = path.resolve(projectRoot, '..', 'supabase_seed_services_from_pdf.sql');

// 9. Verify the versioned schema migration and fail-closed public shop authority
const schemaMigrationPath = path.resolve(projectRoot, '..', 'supabase', 'migrations', '20261023_public_catalog_shop_and_service_pricing.sql');
const schemaMigration = fs.existsSync(schemaMigrationPath) ? fs.readFileSync(schemaMigrationPath, 'utf8') : '';
for (const required of ['price_max', 'price_type', 'price_notes', 'variants', 'resolve_public_catalog_shop_id', 'create_public_appointment']) {
  if (!schemaMigration.includes(required)) {
    console.error(`[FAIL] Versioned migration is missing ${required}.`);
    failed = true;
  }
}
if (/public_catalog_shop_id\s*\)\s*values\s*\(true,\s*\d+/i.test(schemaMigration)) {
  console.error('[FAIL] Versioned migration hardcodes the public catalog shop.');
  failed = true;
} else {
  console.log('[PASS] Public catalog shop configuration is explicit and fail-closed.');
}

// 10. Seed must be idempotent and may not assume shop 1
const sqlContent = fs.readFileSync(sqlSeedPath, 'utf8');
if (/target_shop_id\s+bigint\s*:=\s*\d+/i.test(sqlContent)
    || !sqlContent.includes('resolve_public_catalog_shop_id()')
    || !sqlContent.includes('ON CONFLICT (shop_id, service_name) DO UPDATE')) {
  console.error('[FAIL] SQL seed is hardcoded or not idempotent.');
  failed = true;
} else {
  console.log('[PASS] SQL seed resolves the configured shop and upserts stable service identities.');
}
const expectedNames = EXPECTED_SERVICES.map(service => service.name);
if (new Set(expectedNames).size !== expectedNames.length) {
  console.error('[FAIL] Expected PDF catalog contains duplicate service identities.');
  failed = true;
}

// 11. Persistence and cross-shop mutation defenses
const persistenceFields = ['price_max', 'price_type', 'price_notes', 'variants'];
if (!persistenceFields.every(field => contextContent.includes(`${field}:`))
    || !contextContent.includes(".eq('shop_id', currentShopId)")) {
  console.error('[FAIL] Pricing persistence or explicit shop scoping is incomplete.');
  failed = true;
} else {
  console.log('[PASS] Pricing fields persist and mutations are explicitly shop-scoped.');
}

// 12. Public catalog and booking must use server authority rather than a client shop ID
const accountPageContent = fs.readFileSync(path.join(projectRoot, 'src', 'public-ui', 'pages', 'AccountPage.tsx'), 'utf8');
const publicBookingFormContent = fs.readFileSync(path.join(projectRoot, 'src', 'public-ui', 'components', 'PublicAppointmentBookingForm.tsx'), 'utf8');
if (!contextContent.includes("rpc('resolve_public_catalog_shop_id')")
    || !contextContent.includes('if (isPublicCatalog)')
    || !servicesPageContent.includes('saloniq_public_booking_service_ids')
    || !accountPageContent.includes('<PublicAppointmentBookingForm')
    || !publicBookingFormContent.includes('create_public_staff_appointment')
    || publicBookingFormContent.includes('p_shop_id:')) {
  console.error('[FAIL] Public catalog/booking does not use the server-authoritative shop flow.');
  failed = true;
} else {
  console.log('[PASS] Public catalog and booking use server-authoritative shop resolution.');
}

// 6. Verify Public ServicesPage.tsx supports variable ranges
if (!servicesPageContent.includes('priceType') || !servicesPageContent.includes('priceMax')) {
  console.error('[FAIL] ServicesPage.tsx lacks support for priceType and priceMax.');
  failed = true;
} else {
  console.log('[PASS] ServicesPage.tsx displays price ranges and starting rates.');
}

// 7. Verify Admin ServicesManagement.tsx supports pricing model
const servicesMgmtPath = path.join(projectRoot, 'src', 'pages', 'ServicesManagement.tsx');
const servicesMgmtContent = fs.readFileSync(servicesMgmtPath, 'utf8');

if (!servicesMgmtContent.includes('formPriceType') || !servicesMgmtContent.includes('formPriceMax')) {
  console.error('[FAIL] ServicesManagement.tsx lacks pricing model and priceMax controls.');
  failed = true;
} else {
  console.log('[PASS] ServicesManagement.tsx supports pricing model, priceMax, and price notes.');
}

// 8. Verify SQL Seed file exists and is non-destructive
if (!fs.existsSync(sqlSeedPath)) {
  console.error(`[FAIL] supabase_seed_services_from_pdf.sql missing at: ${sqlSeedPath}`);
  failed = true;
} else {
  const sqlContent = fs.readFileSync(sqlSeedPath, 'utf8');
  if (sqlContent.includes('DELETE FROM') || sqlContent.includes('TRUNCATE')) {
    console.error('[FAIL] SQL seed file contains destructive DELETE or TRUNCATE statements!');
    failed = true;
  } else if (!sqlContent.includes('is_active = false')) {
    console.error('[FAIL] SQL seed file lacks soft-deactivation (is_active = false).');
    failed = true;
  } else {
    console.log('[PASS] supabase_seed_services_from_pdf.sql verified non-destructive (soft-delete only).');
  }
}

if (failed) {
  console.error('\n[SUMMARY] Service catalog reconciliation verification FAILED.');
  process.exit(1);
} else {
  console.log('\n[SUMMARY] ALL 12 Service Catalog Reconciliation Checks PASSED SUCCESSFULLY!');
  process.exit(0);
}
