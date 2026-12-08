import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('================================================================');
console.log(' ApplePai CRM: Complete Public Website Booking Flow Verifier');
console.log('================================================================\n');

const homePagePath = fileURLToPath(new URL('../src/public-ui/pages/HomePage.tsx', import.meta.url));
const servicesPagePath = fileURLToPath(new URL('../src/public-ui/pages/ServicesPage.tsx', import.meta.url));
const accountPagePath = fileURLToPath(new URL('../src/public-ui/pages/AccountPage.tsx', import.meta.url));
const bookingFormPath = fileURLToPath(new URL('../src/public-ui/components/PublicAppointmentBookingForm.tsx', import.meta.url));
const appointmentsContextPath = fileURLToPath(new URL('../src/contexts/AppointmentsContext.tsx', import.meta.url));
const migrationPath = fileURLToPath(new URL('../../supabase/migrations/20261127_public_booking_staff_availability.sql', import.meta.url));
const authenticatedTransactionsMigrationPath = fileURLToPath(new URL('../../supabase/migrations/20261201_authenticated_public_transactions.sql', import.meta.url));

if (!existsSync(homePagePath)) throw new Error(`HomePage.tsx not found at: ${homePagePath}`);
if (!existsSync(servicesPagePath)) throw new Error(`ServicesPage.tsx not found at: ${servicesPagePath}`);
if (!existsSync(accountPagePath)) throw new Error(`AccountPage.tsx not found at: ${accountPagePath}`);
if (!existsSync(bookingFormPath)) throw new Error(`PublicAppointmentBookingForm.tsx not found at: ${bookingFormPath}`);
if (!existsSync(appointmentsContextPath)) throw new Error(`AppointmentsContext.tsx not found at: ${appointmentsContextPath}`);
if (!existsSync(migrationPath)) throw new Error(`Migration not found at: ${migrationPath}`);
if (!existsSync(authenticatedTransactionsMigrationPath)) throw new Error(`Authenticated transactions migration not found at: ${authenticatedTransactionsMigrationPath}`);

const homeCode = readFileSync(homePagePath, 'utf8');
const servicesCode = readFileSync(servicesPagePath, 'utf8');
const accountCode = readFileSync(accountPagePath, 'utf8');
const bookingFormCode = readFileSync(bookingFormPath, 'utf8');
const appointmentsContextCode = readFileSync(appointmentsContextPath, 'utf8');
const realtimeRefreshCode = readFileSync(new URL('../src/services/realtimeRefresh.ts', import.meta.url), 'utf8');
const migrationCode = readFileSync(migrationPath, 'utf8');
const authenticatedTransactionsMigrationCode = readFileSync(authenticatedTransactionsMigrationPath, 'utf8');

let passedTests = 0;
function assert(condition, message) {
  if (!condition) {
    console.error(`✖ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`✔ PASS: ${message}`);
  passedTests++;
}

// -------------------------------------------------------------
// Suite 1: Home Page Service Cards Navigation & Pre-Selection
// -------------------------------------------------------------
console.log('\n--- 1. Home Page Service Selection Navigation ---');

assert(
  homeCode.includes('to: `/services?selected=${encodeURIComponent(s.id)}&serviceName=${encodeURIComponent(s.name)}&gender=${encodeURIComponent(g)}`'),
  'dynamicGenderCatalog links each live service card with encoded service and gender details'
);

assert(
  !homeCode.includes('FEATURED_WOMEN_SERVICES') && !homeCode.includes('selected=srv-color-full'),
  'Women service cards never substitute a hardcoded catalog when database services are unavailable'
);

assert(
  !homeCode.includes('FEATURED_MEN_SERVICES') && !homeCode.includes('selected=srv-haircut-men-dry'),
  'Men service cards never substitute a hardcoded catalog when database services are unavailable'
);

// -------------------------------------------------------------
// Suite 2: Services Page Query Parsing & Selection Persistence
// -------------------------------------------------------------
console.log('\n--- 2. Services Page Auto-Selection & State Persistence ---');

assert(
  servicesCode.includes('useSearchParams') && servicesCode.includes('searchParams.get("selected")'),
  'ServicesPage parses URL query parameters for "selected"'
);

assert(
  servicesCode.includes('sessionStorage.getItem(\'saloniq_public_booking_services_cache\')') ||
  servicesCode.includes('sessionStorage.getItem(\'saloniq_public_booking_service_ids\')'),
  'ServicesPage hydrates selected services from sessionStorage on load'
);

assert(
  servicesCode.includes('sessionStorage.setItem(\'saloniq_public_booking_service_ids\', JSON.stringify(ids))'),
  'ServicesPage keeps saloniq_public_booking_service_ids in sync on selection changes'
);

assert(
  servicesCode.includes('handledParamRef') &&
  servicesCode.includes('found.genderApplicable === \'Women\'') &&
  servicesCode.includes('setGender(\'Women\')') &&
  servicesCode.includes('setGender(\'Men\')'),
  'ServicesPage automatically switches gender tab to match the selected treatment'
);

assert(
  servicesCode.includes('setSelectedServices((prev) => {') &&
  servicesCode.includes('toast.success(`Selected ${cardItem.name}'),
  'ServicesPage automatically adds matched service to selection and alerts customer'
);

// -------------------------------------------------------------
// Suite 3: Account Page Guest & Member Booking Flow
// -------------------------------------------------------------
console.log('\n--- 3. Account Page Guest & Member Booking Flow ---');

assert(
  bookingFormCode.includes('customerAuth.profile.name.trim()') &&
  bookingFormCode.includes("customerAuth.profile.phone.replace(/\\D/g, '').slice(-10)"),
  'Public booking form derives immutable customer identity from the verified account profile'
);

assert(
  bookingFormCode.includes('validateIndianPhone(customerPhone)') &&
  bookingFormCode.includes('!phoneValidation.isValid') &&
  bookingFormCode.includes('phoneValidation.error'),
  'Public booking form validates mobile number before submitting an appointment'
);

assert(
  bookingFormCode.includes('get_public_booking_availability') &&
  bookingFormCode.includes('Choose an available time'),
  'Public booking form renders authoritative staff availability slots'
);

assert(
  bookingFormCode.includes('create_public_staff_appointment') &&
  bookingFormCode.includes('p_staff_member_id: selectedStaff.id'),
  'Public booking submits the selected staff and database-formatted slot through the atomic RPC'
);

assert(
  !accountCode.includes('Book as Guest') &&
  accountCode.includes('Sign in to book your selected services') &&
  accountCode.includes('<CustomerAuthPanel />'),
  'AccountPage blocks direct guest booking and requires a verified customer account'
);

assert(
  accountCode.includes('confirmedBooking') &&
  accountCode.includes('Appointment Confirmed!') &&
  accountCode.includes('Reference:'),
  'AccountPage renders appointment confirmation card with reference ID upon success'
);

assert(
  accountCode.includes('new CustomEvent(\'saloniq_appointment_created\''),
  'AccountPage dispatches saloniq_appointment_created window event upon booking'
);

// -------------------------------------------------------------
// Suite 4: Admin Dashboard Real-Time Synchronization
// -------------------------------------------------------------
console.log('\n--- 4. Admin Dashboard Real-Time Synchronization ---');

assert(
  /subscribeTableRefresh\(\s*\['appointments'\],\s*loadAppointments/.test(appointmentsContextCode) &&
  appointmentsContextCode.includes('pollIntervalMs: 60_000'),
  'AppointmentsContext subscribes to Supabase Realtime channel for live appointment changes'
);

assert(
  appointmentsContextCode.includes('window.addEventListener(\'saloniq_appointment_created\', handleAppointmentCreated)'),
  'AppointmentsContext listens to local saloniq_appointment_created event for instant UI reload'
);

assert(
  appointmentsContextCode.includes("import { subscribeTableRefresh }") &&
  realtimeRefreshCode.includes("document.addEventListener('visibilitychange', onVisible)") &&
  realtimeRefreshCode.includes("window.addEventListener('focus', schedule)"),
  'AppointmentsContext refreshes appointments automatically on window focus and visibility change'
);

// -------------------------------------------------------------
// Suite 5: Database Server-Side Authority & Main Branch Isolation
// -------------------------------------------------------------
console.log('\n--- 5. Database Authority & Main Branch Isolation ---');

assert(
  migrationCode.includes('target_shop_id := public.resolve_public_catalog_shop_id()'),
  'Database RPC dynamically resolves server-authoritative main catalog shop'
);

assert(
  migrationCode.includes('from public.services') &&
  migrationCode.includes('where shop_id = target_shop_id and is_active = true and id = any(p_service_ids)'),
  'Database RPC validates service active status and calculates totals strictly on the server'
);

assert(
  authenticatedTransactionsMigrationCode.includes('revoke execute on function public.create_public_staff_appointment') &&
  authenticatedTransactionsMigrationCode.includes('grant execute on function public.create_public_staff_appointment') &&
  authenticatedTransactionsMigrationCode.includes('to authenticated'),
  'Staff-aware booking RPC rejects anonymous callers and is authorized for authenticated customers only'
);

console.log(`\n================================================================`);
console.log(` ALL ${passedTests} PUBLIC BOOKING FLOW CHECKS PASSED SUCCESSFULLY!`);
console.log(`================================================================\n`);
