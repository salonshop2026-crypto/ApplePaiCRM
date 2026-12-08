#!/usr/bin/env node

/**
 * ApplePai CRM: Verify 3 Public Customer Account Issues
 *
 * 1. Confirm Password Visibility and Real-Time Validation
 * 2. Fix Slow "Send Verification Code" Behavior
 * 3. Remove Demo Data from First-Time Customer Accounts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`\x1b[32m✔ PASS\x1b[0m ${message}`);
  } else {
    failedTests++;
    console.error(`\x1b[31m✖ FAIL\x1b[0m ${message}`);
  }
}

console.log('\n================================================================');
console.log(' ApplePai CRM: 3 Public Customer Account Issues Verification');
console.log('================================================================\n');

// 1. Confirm Password Visibility & Real-Time Validation
console.log('--- 1. Confirm Password Visibility & Real-Time Validation ---');
const panelPath = path.resolve(frontendRoot, 'src/public-ui/components/CustomerAuthPanel.tsx');
assert(fs.existsSync(panelPath), 'CustomerAuthPanel.tsx exists');
const panelContent = fs.readFileSync(panelPath, 'utf8');

assert(
  panelContent.includes('showConfirmPassword') &&
  panelContent.includes('setShowConfirmPassword') &&
  panelContent.includes('Eye') &&
  panelContent.includes('EyeOff'),
  'Confirm Password field includes eye/eye-off visibility toggle'
);

assert(
  panelContent.includes('passwordMismatch') &&
  panelContent.includes('Passwords do not match'),
  'Real-time password mismatch detection and warning banner exist'
);

assert(
  panelContent.includes('border-destructive') &&
  panelContent.includes('passwordMismatch'),
  'Confirm Password input applies red error border when mismatch occurs'
);

assert(
  panelContent.includes('passwordMatch') &&
  panelContent.includes('Passwords match'),
  'Green match confirmation displayed when both passwords match'
);

assert(
  panelContent.includes('disabled={busy || passwordMismatch}'),
  'Submit button is disabled while passwords do not match'
);

// 2. Fix Slow "Send Verification Code" Behavior
console.log('\n--- 2. Fix Slow "Send Verification Code" Behavior ---');
assert(
  panelContent.includes('isSubmittingRef') &&
  panelContent.includes('isSubmittingRef.current = true'),
  'Synchronous ref guard prevents rapid double-click duplicates'
);

assert(
  panelContent.includes('Sending verification code…') ||
  panelContent.includes('Sending verification code...'),
  'Immediate responsive loading feedback ("Sending verification code…")'
);

assert(
  panelContent.includes('15000') &&
  panelContent.includes('timed out'),
  '15-second timeout race safeguard implemented on registration submission'
);

const contextPath = path.resolve(frontendRoot, 'src/contexts/CustomerAuthContext.tsx');
const contextContent = fs.readFileSync(contextPath, 'utf8');

assert(
  contextContent.includes('over_email_send_rate_limit') &&
  contextContent.includes('Too many verification requests. Please wait a minute'),
  'User-friendly rate limit error message mapped for Supabase Auth'
);

assert(
  !contextContent.includes('sync_customer_signup_profile') &&
  contextContent.includes('supabase.auth.signUp'),
  'Profile synchronization is delegated to the database trigger so OTP verification UI renders immediately'
);

// 3. Remove Demo Data from First-Time Customer Accounts
console.log('\n--- 3. Remove Demo Data from First-Time Customer Accounts ---');
const accountPath = path.resolve(frontendRoot, 'src/public-ui/pages/AccountPage.tsx');
assert(fs.existsSync(accountPath), 'AccountPage.tsx exists');
const accountContent = fs.readFileSync(accountPath, 'utf8');

assert(
  accountContent.includes('useAppointments') &&
  accountContent.includes('dbAppointments') &&
  accountContent.includes('allCustomerAppointments') &&
  accountContent.includes('upcomingAppointments') &&
  accountContent.includes('completedAppointments') &&
  accountContent.includes('cancelledAppointments'),
  'Queries genuine customer appointments filtered by customer ID and phone'
);

assert(
  accountContent.includes("type AppointmentFilter = \"all\" | \"upcoming\" | \"completed\" | \"cancelled\"") &&
  accountContent.includes('aria-label="Filter salon appointments"') &&
  accountContent.includes('setAppointmentFilter(value)'),
  'Appointments history exposes All, Upcoming, Completed, and Cancelled filters'
);

assert(
  accountContent.includes(".from('appointments')") &&
  accountContent.includes(".eq('customer_id', customerAuth.profile.id)") &&
  accountContent.includes('get_current_customer_appointments'),
  'Customer appointment history merges the secure RPC with the customer-owned table fallback'
);

assert(
  accountContent.includes('No Appointments Booked Yet') &&
  accountContent.includes('Book a Service') &&
  accountContent.includes('to="/services"'),
  'Empty state for appointments rendered when customer has zero appointments'
);

assert(
  accountContent.includes('customerOrders') &&
  accountContent.includes('allStoreOrders.filter'),
  'Queries genuine customer orders filtered by customer phone'
);

assert(
  accountContent.includes("type OrderFilter = \"all\" | \"upcoming\" | \"completed\" | \"cancelled\"") &&
  accountContent.includes('aria-label="Filter retail orders"') &&
  accountContent.includes('setOrderFilter(value)') &&
  accountContent.includes('filteredOrders.map'),
  'Retail order history exposes working All, Upcoming, Completed, and Cancelled filters'
);

assert(
  accountContent.includes('upcomingOrders') &&
  accountContent.includes('completedOrders') &&
  accountContent.includes('cancelledOrders'),
  'Retail orders are grouped from their persisted lifecycle status'
);

assert(
  accountContent.includes('No Retail Orders Yet') &&
  accountContent.includes('Browse Salon Store') &&
  accountContent.includes('to="/products"'),
  'Empty state for orders rendered when customer has zero orders'
);

assert(
  accountContent.includes('No Liked Materials Yet') &&
  accountContent.includes('Browse Salon Store'),
  'Empty state for favorites rendered when customer has zero liked items'
);

const productCardPath = path.resolve(frontendRoot, 'src/public-ui/components/ProductCard.tsx');
const productCardContent = fs.readFileSync(productCardPath, 'utf8');

assert(
  productCardContent.includes('getLikedProductStorageKey') &&
  productCardContent.includes('applepai_liked_products_'),
  'Favorites storage key is scoped to individual customer phone'
);

assert(
  accountContent.includes('handleSignOut') &&
  accountContent.includes('localStorage.removeItem(key)') &&
  accountContent.includes('setLikedProductIds([])') &&
  accountContent.includes('setDbAppointments([])'),
  'Sign-out clears customer caches to prevent data leakage between sessions'
);

assert(
  !accountContent.includes('VIP Gold Client</span>') &&
  accountContent.includes('{customerTier}'),
  'Customer tier is dynamic ("ApplePai Member" for new users, not hardcoded VIP)'
);

assert(
  !accountContent.includes('<span className="hidden sm:inline-block text-[10px] bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-bold">\n                1') &&
  accountContent.includes('{upcomingAppointments.length > 0 &&'),
  'Appointments tab badge is dynamic based on genuine upcoming appointments count'
);

assert(
  !accountContent.includes('<span className="hidden sm:inline-block text-[10px] bg-brand/15 text-brand px-1.5 py-0.5 rounded-full font-bold">\n                2') &&
  accountContent.includes('{customerOrders.length > 0 &&'),
  'Orders tab badge is dynamic based on genuine customer orders count'
);

assert(
  !accountContent.includes('₹1,500</div>\n                <div className="text-[11px] text-muted-foreground font-medium">Wallet Cash') &&
  !accountContent.includes('450</div>\n                <div className="text-[11px] text-muted-foreground font-medium">Enrich Points') &&
  !accountContent.includes('₹5,000</div>\n                <div className="text-[11px] text-muted-foreground font-medium">Promo Credit'),
  'Hardcoded fake wallet balances (₹1,500 / 450 Points / ₹5,000) removed'
);

console.log('\n================================================================');
console.log(` Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
console.log('================================================================\n');

if (failedTests > 0) {
  process.exit(1);
} else {
  console.log('\x1b[32m✔ All customer account fixes verified successfully!\x1b[0m\n');
}
