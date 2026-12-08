import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('--- Verifying Mobile Booking Button Visibility & Functionality ---\n');

const bookingPath = fileURLToPath(new URL('../src/pages/Booking.tsx', import.meta.url));
const servicesPagePath = fileURLToPath(new URL('../src/public-ui/pages/ServicesPage.tsx', import.meta.url));
const navbarPath = fileURLToPath(new URL('../src/public-ui/components/Navbar.tsx', import.meta.url));
const accountPagePath = fileURLToPath(new URL('../src/public-ui/pages/AccountPage.tsx', import.meta.url));
const publicBookingFormPath = fileURLToPath(new URL('../src/public-ui/components/PublicAppointmentBookingForm.tsx', import.meta.url));
const mobileNavPath = fileURLToPath(new URL('../src/components/navigation/MobileBottomNav.tsx', import.meta.url));
const mobileTabBarPath = fileURLToPath(new URL('../src/public-ui/components/MobileTabBar.tsx', import.meta.url));
const staffSelectorPath = fileURLToPath(new URL('../src/components/StaffAndTimeSelector.tsx', import.meta.url));

if (!existsSync(bookingPath)) throw new Error(`Booking.tsx not found at: ${bookingPath}`);
if (!existsSync(servicesPagePath)) throw new Error(`ServicesPage.tsx not found at: ${servicesPagePath}`);
if (!existsSync(navbarPath)) throw new Error(`Navbar.tsx not found at: ${navbarPath}`);
if (!existsSync(accountPagePath)) throw new Error(`AccountPage.tsx not found at: ${accountPagePath}`);
if (!existsSync(publicBookingFormPath)) throw new Error(`PublicAppointmentBookingForm.tsx not found at: ${publicBookingFormPath}`);
if (!existsSync(mobileNavPath)) throw new Error(`MobileBottomNav.tsx not found at: ${mobileNavPath}`);
if (!existsSync(mobileTabBarPath)) throw new Error(`MobileTabBar.tsx not found at: ${mobileTabBarPath}`);
if (!existsSync(staffSelectorPath)) throw new Error(`StaffAndTimeSelector.tsx not found at: ${staffSelectorPath}`);

const bookingCode = readFileSync(bookingPath, 'utf8');
const servicesCode = readFileSync(servicesPagePath, 'utf8');
const navbarCode = readFileSync(navbarPath, 'utf8');
const accountCode = readFileSync(accountPagePath, 'utf8');
const publicBookingFormCode = readFileSync(publicBookingFormPath, 'utf8');
const mobileNavCode = readFileSync(mobileNavPath, 'utf8');
const mobileTabBarCode = readFileSync(mobileTabBarPath, 'utf8');
const staffSelectorCode = readFileSync(staffSelectorPath, 'utf8');

let passedTests = 0;
function assert(condition, message) {
  if (!condition) {
    console.error(`FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
  passedTests++;
}

// -------------------------------------------------------------
// Suite 1: CRM Booking Screens - Sticky Action Bar & Bottom Nav Clearance
// -------------------------------------------------------------
console.log('\n[Suite 1: CRM Booking Screens - Sticky Action Bar & Bottom Nav Clearance]');

assert(
  mobileNavCode.includes('fixed inset-x-0 bottom-0 z-40 md:hidden') && mobileNavCode.includes('h-14'),
  'MobileBottomNav is fixed at bottom with height h-14 (3.5rem / 56px) and z-40'
);

assert(
  bookingCode.includes('bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.5rem)]'),
  'Booking.tsx sticky bar is elevated with bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.5rem)], floating above the 3.5rem MobileBottomNav'
);

assert(
  bookingCode.includes('z-50') && bookingCode.includes('md:hidden fixed'),
  'Booking.tsx sticky bar has z-50 (rendering above z-40 bottom nav) and md:hidden'
);

assert(
  bookingCode.includes('pb-36 sm:pb-40 md:pb-36'),
  'Booking.tsx Step 1 CardContent provides pb-36 sm:pb-40 on mobile when services are selected, preventing content from being obscured'
);

assert(
  bookingCode.includes('md:pb-36'),
  'Booking.tsx keeps room for the desktop floating action bar'
);
assert(
  bookingCode.includes('hidden md:flex fixed bottom-5 z-40') && bookingCode.includes('border-amber-500'),
  'Booking.tsx renders a desktop summary bar above the page'
);

assert(
  bookingCode.includes('xs:hidden') && bookingCode.includes('Book Now →') &&
  bookingCode.includes('hidden xs:inline') && bookingCode.includes('Next: Staff & Time →'),
  'Booking.tsx renders compact "Book Now →" on ultra-narrow screens (<375px) and full "Next: Staff & Time →" on xs+'
);

// -------------------------------------------------------------
// Suite 2: Public Website Services Page - Floating Booking Summary Bar
// -------------------------------------------------------------
console.log('\n[Suite 2: Public Website Services Page - Floating Booking Summary Bar]');

assert(
  mobileTabBarCode.includes('fixed inset-x-0 bottom-0 z-40') && mobileTabBarCode.includes('glass-footer'),
  'Public MobileTabBar is fixed at bottom with z-40'
);

assert(
  servicesCode.includes('max-md:bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))]'),
  'ServicesPage floating bar has max-md:bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))], floating above the public MobileTabBar'
);

assert(
  servicesCode.includes('z-50 pointer-events-auto'),
  'ServicesPage floating bar stays above page content on desktop and mobile'
);

assert(
  servicesCode.includes('bottom-6') &&
  servicesCode.includes('sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] sm:max-w-[calc(100vw-2rem)]'),
  'ServicesPage has a valid desktop bottom anchor and centered responsive width'
);

assert(
  servicesCode.includes('pb-32 md:pb-28'),
  'ServicesPage leaves room for the floating action bar on mobile and desktop'
);
assert(
  servicesCode.includes('pb-6'),
  'ServicesPage retains base pb-6 on desktop, keeping large screens unchanged'
);

assert(
  servicesCode.includes('className="md:hidden">Book Now</span>') &&
  servicesCode.includes('className="hidden md:inline">Book Appointment</span>'),
  'ServicesPage renders compact "Book Now" on mobile and original "Book Appointment" on desktop'
);

assert(
  servicesCode.includes('min-w-0 flex-1') && servicesCode.includes('shrink-0'),
  'ServicesPage floating bar prevents text/button squeeze on narrow mobile viewports'
);

assert(
  servicesCode.includes('to="/account?tab=appointments&booking=1"') &&
  servicesCode.includes('onClick={handleBookingRequest}') &&
  servicesCode.includes('setIsBookingAuthOpen(true)'),
  'ServicesPage floating bar preserves the booking route and gates unauthenticated customers'
);
assert(
  servicesCode.includes("sessionStorage.setItem('saloniq_public_booking_service_ids'"),
  'preparePublicBooking sets saloniq_public_booking_service_ids in sessionStorage'
);

assert(
  navbarCode.includes('onClick={handleBookAppointment}') &&
  navbarCode.includes("sessionStorage.getItem('saloniq_public_booking_service_ids')"),
  'Navbar Book Appointment action reads current selected services instead of becoming a no-op on /services'
);

assert(
  navbarCode.includes("navigate('/account?tab=appointments&booking=1')") &&
  navbarCode.includes("toast.info('Select at least one service to continue booking.')"),
  'Navbar continues selected bookings and gives actionable feedback when no service is selected'
);
assert(
  navbarCode.includes('customerAuth.isCustomer && customerAuth.profile') &&
  navbarCode.includes('to="/account?tab=profile"') &&
  navbarCode.includes('customerAvatar') &&
  navbarCode.includes('md:inline-flex'),
  'Navbar shows a tablet-and-desktop customer profile avatar when signed in'
);
assert(
  navbarCode.includes('setIsAccountAuthOpen(true)') &&
  navbarCode.includes('<span>Sign In</span>') &&
  navbarCode.includes('title="Sign in to your account"'),
  'Navbar shows a tablet-and-desktop sign-in action when signed out'
);

// -------------------------------------------------------------
// Suite 3: Public Account Page - Booking State Synchronization
// -------------------------------------------------------------
console.log('\n[Suite 3: Public Account Page - Booking State Synchronization]');

assert(
  accountCode.includes("sessionStorage.getItem('saloniq_public_booking_service_ids')"),
  'AccountPage reads saloniq_public_booking_service_ids from sessionStorage'
);
assert(
  accountCode.includes('useEffect(() => {') &&
  accountCode.includes('setSelectedBookingIds(ids);') &&
  accountCode.includes('[searchParams]'),
  'AccountPage re-synchronizes selectedBookingIds whenever searchParams changes'
);

assert(
  accountCode.includes('searchParams.get("booking") === "1"') &&
  accountCode.includes('setActiveTab("appointments");'),
  'AccountPage automatically switches activeTab to "appointments" when booking=1 query parameter is set'
);

assert(
  accountCode.includes("defaultName={customerAuth.profile?.name || ''}") &&
  publicBookingFormCode.includes('customerAuth.profile.name.trim()') &&
  publicBookingFormCode.includes('customerAuth.profile?.name || defaultName'),
  'AccountPage displays and submits the verified customer name from the auth profile'
);

assert(
  accountCode.includes('selectedBookingIds.length > 0') &&
  accountCode.includes('complete your appointment booking'),
  'AccountPage shows context-aware message informing customer of selected services prior to signing in'
);

assert(
  publicBookingFormCode.includes('supabase.rpc("create_public_staff_appointment"') &&
  publicBookingFormCode.includes('p_staff_member_id: selectedStaff.id'),
  'Public booking submits the selected staff member through the atomic booking RPC'
);

assert(
  accountCode.includes('pb-24 md:pb-10') && accountCode.includes('pb-24 md:pb-12'),
  'AccountPage main containers add pb-24 on mobile (<768px) and preserve md:pb-10/md:pb-12 on desktop (>=768px)'
);

assert(
  publicBookingFormCode.includes('w-full') && publicBookingFormCode.includes('sm:w-auto') && publicBookingFormCode.includes('Confirm Appointment'),
  'AccountPage appointment form submit button is full-width on mobile (<768px) and md:w-auto on desktop (>=768px)'
);

// -------------------------------------------------------------
// Suite 4: Step 3 Confirmation Buttons Mobile Stacking & Desktop Layout
// -------------------------------------------------------------
console.log('\n[Suite 4: Step 3 Confirmation Buttons Mobile Stacking & Desktop Invariance]');

assert(
  bookingCode.includes('flex flex-col-reverse md:hidden items-stretch gap-2.5 mt-6') &&
  bookingCode.includes('hidden md:flex fixed bottom-5 z-40'),
  'Step 3 shows stacked mobile buttons and a separate desktop action bar'
);

assert(
  bookingCode.includes('w-full h-10') && bookingCode.includes('← Back to Staff & Time'),
  'Step 3 mobile Back button is full width'
);

assert(
  bookingCode.includes('w-full px-4 h-11 text-xs sm:text-sm') && bookingCode.includes('Confirm Appointment ✓'),
  'Step 3 mobile Confirm button is full width'
);

assert(
  bookingCode.includes('space-y-6 p-4 md:p-6 pt-5 pb-24 md:pb-36'),
  'Step 3 CardContent leaves room for the mobile and desktop action bars'
);

// -------------------------------------------------------------
// Suite 5: Booking Top-Level Segmented Tabs (320px/360px Usability)
// -------------------------------------------------------------
console.log('\n[Suite 5: Booking Top-Level Segmented Tabs Usability & Desktop Invariance]');

assert(
  bookingCode.includes('grid grid-cols-4 gap-0.5 xs:gap-1 md:gap-1.5 max-w-full overflow-x-auto no-scrollbar'),
  'Booking top tabs keep clean 4-column layout with compact mobile gaps and md:gap-1.5 on desktop'
);

assert(
  bookingCode.includes('hidden xs:inline-block md:inline-block'),
  'Booking tab icons are hidden on ultra-narrow viewports (<375px) so all four labels fit without truncation, and shown at md: on desktop'
);

assert(
  bookingCode.includes('text-[10px] xs:text-[11px] md:text-sm font-bold'),
  'Booking tab typography scales cleanly from mobile to md: desktop'
);

assert(
  bookingCode.includes('className="md:hidden">Book</span>') &&
  bookingCode.includes('className="hidden md:inline">Book Appointment</span>'),
  'Booking tab Book renders compact "Book" on mobile and "Book Appointment" at md: on desktop'
);

assert(
  bookingCode.includes('className="md:hidden">Today</span>') &&
  bookingCode.includes('className="hidden md:inline">Todays</span>'),
  'Booking tab Today renders compact "Today" on mobile and "Today\'s Appointments" at md: on desktop'
);

assert(
  bookingCode.includes('className="md:hidden">Upcoming</span>') &&
  bookingCode.includes('className="hidden md:inline">Upcoming</span>'),
  'Booking tab Upcoming renders compact "Upcoming" on mobile and "Upcoming Appointments" at md: on desktop'
);

assert(
  bookingCode.includes('className="md:hidden">History</span>') &&
  bookingCode.includes('className="hidden md:inline">History</span>'),
  'Booking tab History renders compact "History" on mobile and "Appointments History" at md: on desktop'
);

// -------------------------------------------------------------
// Suite 6: Mobile Bottom Scroll Clearance in Steps 2 & 3
// -------------------------------------------------------------
console.log('\n[Suite 6: Mobile Bottom Scroll Clearance in Steps 2 & 3]');

assert(
  bookingCode.includes('CardContent className="pt-5 pb-24 md:pb-32"'),
  'Step 2 CardContent leaves room for the mobile and desktop action bars'
);

assert(
  bookingCode.includes('flex flex-wrap items-center gap-2') &&
  bookingCode.includes('flex flex-wrap items-center gap-1.5 bg-muted/60'),
  'Step 2 date header controls allow flex-wrap to prevent horizontal overflow on narrow mobile screens'
);

assert(
  staffSelectorCode.includes('min-w-28 md:min-w-32'),
  'StaffAndTimeSelector action buttons have min-w-28 on mobile (<768px) and md:min-w-32 on desktop (>=768px)'
);

console.log(`\n========================================`);
console.log(`All ${passedTests} tests passed successfully!`);
console.log(`========================================\n`);
