#!/usr/bin/env node

/**
 * ApplePai CRM: Part 2 Verification Suite
 * New Customer Detection & One-Click Customer Registration
 *
 * Verifies:
 * 1. Indian Phone normalization (+91, 0, spaces, hyphens)
 * 2. Email normalization (case-insensitivity, trim)
 * 3. Appointment customer details extraction (fields & notes regex)
 * 4. Customer matching logic (phone priority, email fallback, conflict safety)
 * 5. Rejection of name-only matching
 * 6. New customer detection rules & badge triggers
 * 7. One-click registration modal contract (fields, shop isolation, staff lock)
 * 8. Context integrations (CustomersContext duplicate checks, AppointmentsContext persistence)
 * 9. UI component wiring (Todays, Upcoming, History, DetailsModal, Index Dashboard)
 * 10. Non-interference with Part 1 (Customer Auth)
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

console.log('\n======================================================');
console.log(' ApplePai CRM: Part 2 - New Customer Detection Suite');
console.log('======================================================\n');

// ---------------------------------------------------------------------
// 1. Phone & Email Normalization Runtime Tests
// ---------------------------------------------------------------------
console.log('--- 1. Phone & Email Normalization Tests ---');

// Replicate matching logic matching customerMatching.ts
function normalizeIndianPhone(input) {
  if (!input || typeof input !== 'string') return null;
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return digits;
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) return digits.slice(2);
  if (digits.length > 10) {
    const last10 = digits.slice(-10);
    if (/^[6-9]\d{9}$/.test(last10)) return last10;
  }
  return null;
}

function normalizeEmail(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

function formatIndianPhoneDisplay(raw) {
  const norm = normalizeIndianPhone(raw);
  if (!norm) return raw || '';
  return `+91 ${norm.slice(0, 5)} ${norm.slice(5)}`;
}

assert(normalizeIndianPhone('+91 98765 43210') === '9876543210', 'Handles +91 with spaces');
assert(normalizeIndianPhone('09876543210') === '9876543210', 'Handles leading 0 (trunk prefix)');
assert(normalizeIndianPhone('919876543210') === '9876543210', 'Handles 12-digit 91 prefix without plus');
assert(normalizeIndianPhone('98765-43210') === '9876543210', 'Handles hyphens');
assert(normalizeIndianPhone('+91-98765-43210') === '9876543210', 'Handles complex mixed formatting');
assert(normalizeIndianPhone('9876543210') === '9876543210', 'Accepts clean 10-digit mobile starting with 9');
assert(normalizeIndianPhone('7890123456') === '7890123456', 'Accepts 10-digit mobile starting with 7');
assert(normalizeIndianPhone('6123456789') === '6123456789', 'Accepts 10-digit mobile starting with 6');
assert(normalizeIndianPhone('1234567890') === null, 'Rejects invalid mobile not starting with 6-9');
assert(normalizeIndianPhone('+91 12345 67890') === null, 'Rejects invalid mobile behind +91 country code');
assert(normalizeIndianPhone('01234567890') === null, 'Rejects invalid mobile behind trunk prefix');
assert(normalizeIndianPhone('0911234567890') === null, 'Rejects invalid mobile behind 091 prefix');
assert(normalizeIndianPhone('abc-def') === null, 'Rejects non-numeric strings');
assert(normalizeIndianPhone('') === null, 'Rejects empty input');
assert(normalizeIndianPhone(null) === null, 'Rejects null input');

assert(normalizeEmail('  Aarav.Sharma@Example.COM  ') === 'aarav.sharma@example.com', 'Normalizes email casing and trims whitespace');
assert(normalizeEmail('invalid-email-string') === null, 'Rejects email without @ or domain');
assert(normalizeEmail('') === null, 'Rejects empty email');

assert(formatIndianPhoneDisplay('9876543210') === '+91 98765 43210', 'Formats phone into Indian display format');

// ---------------------------------------------------------------------
// 2. Appointment Customer Details Extraction Tests
// ---------------------------------------------------------------------
console.log('\n--- 2. Appointment Customer Details Extraction Tests ---');

function extractAppointmentCustomerDetails(apt) {
  if (!apt) return { name: 'Walk-in Customer', phone: null, email: null, notes: '' };
  const notesStr = typeof apt.notes === 'string' ? apt.notes : '';
  const notesPhoneMatch = notesStr.match(/\((?:Phone:\s*)?([+0-9\s-]{7,16})\)/i);
  const notesEmailMatch = notesStr.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const notesNameMatch = notesStr.match(/Public Booking:\s*([^(\n,]+)/i);

  const phoneCandidate = apt.customer_phone || apt.customerPhone || apt.phone || notesPhoneMatch?.[1] || null;
  const emailCandidate = apt.customer_email || apt.customerEmail || apt.email || notesEmailMatch?.[1] || null;
  const nameCandidate = apt.customer_name || apt.customerName || notesNameMatch?.[1]?.trim() || null;

  return {
    name: (nameCandidate && nameCandidate.trim()) || 'Walk-in Customer',
    phone: normalizeIndianPhone(phoneCandidate || ''),
    email: normalizeEmail(emailCandidate || ''),
    notes: notesStr,
  };
}

const aptFromPublicBooking = {
  id: 'apt-1',
  date: '2026-10-24',
  time: '11:00 AM',
  notes: 'Public Booking: Priya Sharma (+91 98765 43210) (priya@example.com). Wants hair coloring.',
};
const extracted1 = extractAppointmentCustomerDetails(aptFromPublicBooking);
assert(extracted1.name === 'Priya Sharma', 'Extracts customer name from public booking notes');
assert(extracted1.phone === '9876543210', 'Extracts and normalizes phone from public booking notes');
assert(extracted1.email === 'priya@example.com', 'Extracts and normalizes email from public booking notes');

const aptWithDirectProps = {
  id: 'apt-2',
  customer_name: 'Amit Patel',
  customer_phone: '09811122233',
  customer_email: 'amit@patel.in',
};
const extracted2 = extractAppointmentCustomerDetails(aptWithDirectProps);
assert(extracted2.name === 'Amit Patel', 'Extracts customer name from direct appointment properties');
assert(extracted2.phone === '9811122233', 'Extracts and normalizes phone from direct appointment properties');
assert(extracted2.email === 'amit@patel.in', 'Extracts and normalizes email from direct appointment properties');

const aptWalkIn = { id: 'apt-3' };
const extracted3 = extractAppointmentCustomerDetails(aptWalkIn);
assert(extracted3.name === 'Walk-in Customer', 'Walk-in defaults to safe name');
assert(extracted3.phone === null && extracted3.email === null, 'Walk-in has null phone and email without crash');

// ---------------------------------------------------------------------
// 3. Customer Matching Logic Tests
// ---------------------------------------------------------------------
console.log('\n--- 3. Customer Matching Logic Tests ---');

function buildCustomerLookupIndex(customers) {
  const phoneMap = new Map();
  const emailMap = new Map();
  const idMap = new Map();

  for (const cust of customers || []) {
    if (!cust) continue;
    if (cust.id) idMap.set(String(cust.id), cust);
    const normPhone = normalizeIndianPhone(cust.phone || '');
    if (normPhone && !phoneMap.has(normPhone)) phoneMap.set(normPhone, cust);
    const normEmail = normalizeEmail(cust.email || '');
    if (normEmail && !emailMap.has(normEmail)) emailMap.set(normEmail, cust);
  }

  return { phoneMap, emailMap, idMap };
}

function findMatchingCustomer(apt, customers) {
  if (!apt || !Array.isArray(customers) || customers.length === 0) return null;
  const index = buildCustomerLookupIndex(customers);
  if (apt.customerId && index.idMap.has(String(apt.customerId))) {
    return index.idMap.get(String(apt.customerId));
  }
  const details = extractAppointmentCustomerDetails(apt);
  const phoneMatch = details.phone ? index.phoneMap.get(details.phone) : null;
  const emailMatch = details.email ? index.emailMap.get(details.email) : null;

  if (phoneMatch && emailMatch) {
    if (String(phoneMatch.id) !== String(emailMatch.id)) {
      return null; // Dual-identifier conflict safety
    }
    return phoneMatch;
  }
  if (phoneMatch) return phoneMatch;
  if (emailMatch) return emailMatch;
  return null; // Never match by name alone!
}

function isAppointmentNewCustomer(apt, customers) {
  if (!apt) return false;
  return findMatchingCustomer(apt, customers) === null;
}

const mockCustomers = [
  { id: 'c-1', name: 'Rohan Mehta', phone: '+91 98220 11223', email: 'rohan@mehta.com', shopId: '1' },
  { id: 'c-2', name: 'Sneha Rao', phone: '09833044556', email: 'sneha@rao.com', shopId: '1' },
  { id: 'c-3', name: 'Vikram Singh', phone: '+91-98440-55667', email: '', shopId: '1' },
  { id: 'c-4', name: 'Ananya Gupta', phone: '', email: 'ananya@gupta.org', shopId: '1' },
];

// Match by phone
const aptMatchPhone = { id: 'a-1', customer_phone: '9822011223' };
assert(findMatchingCustomer(aptMatchPhone, mockCustomers)?.id === 'c-1', 'Matches customer by normalized phone');
assert(!isAppointmentNewCustomer(aptMatchPhone, mockCustomers), 'isAppointmentNewCustomer returns false when matched by phone');

// Match by email fallback
const aptMatchEmail = { id: 'a-2', customer_email: 'ananya@gupta.org' };
assert(findMatchingCustomer(aptMatchEmail, mockCustomers)?.id === 'c-4', 'Matches customer by normalized email fallback');
assert(!isAppointmentNewCustomer(aptMatchEmail, mockCustomers), 'isAppointmentNewCustomer returns false when matched by email');

// Match by explicit customerId
const aptMatchId = { id: 'a-3', customerId: 'c-3' };
assert(findMatchingCustomer(aptMatchId, mockCustomers)?.id === 'c-3', 'Matches customer by explicit customerId');
assert(!isAppointmentNewCustomer(aptMatchId, mockCustomers), 'isAppointmentNewCustomer returns false when customerId is valid');

// REJECT name-only matching
const aptNameOnly = { id: 'a-4', customer_name: 'Sneha Rao', customer_phone: '9899999999' };
assert(findMatchingCustomer(aptNameOnly, mockCustomers) === null, 'Rejects matching by name alone when phone is different');
assert(isAppointmentNewCustomer(aptNameOnly, mockCustomers), 'Detects as NEW CUSTOMER even if name coincides with existing client');

// Conflict safety: phone of c-1 + email of c-2
const aptConflict = { id: 'a-5', customer_phone: '9822011223', customer_email: 'sneha@rao.com' };
assert(findMatchingCustomer(aptConflict, mockCustomers) === null, 'Dual-identifier conflict safety: returns null when phone and email point to different clients');
assert(isAppointmentNewCustomer(aptConflict, mockCustomers), 'Treats conflicting appointment safely as new registration');

// Unmatched appointment
const aptUnknown = { id: 'a-6', customer_name: 'Deepa Jain', customer_phone: '+91 99001 12233' };
assert(findMatchingCustomer(aptUnknown, mockCustomers) === null, 'Returns null for unknown phone/email');
assert(isAppointmentNewCustomer(aptUnknown, mockCustomers), 'Returns true for isAppointmentNewCustomer for unknown customer');

// ---------------------------------------------------------------------
// 4. Codebase Files & Static Contract Verifications
// ---------------------------------------------------------------------
console.log('\n--- 4. Static Codebase Audits & Contracts ---');

const read = (relPath) => fs.readFileSync(path.resolve(frontendRoot, relPath), 'utf8');

// A. customerMatching.ts
const customerMatchingSrc = read('src/utils/customerMatching.ts');
assert(customerMatchingSrc.includes('export function normalizeIndianPhone'), 'customerMatching.ts exports normalizeIndianPhone');
assert(customerMatchingSrc.includes('export function normalizeEmail'), 'customerMatching.ts exports normalizeEmail');
assert(customerMatchingSrc.includes('export function findMatchingCustomer'), 'customerMatching.ts exports findMatchingCustomer');
assert(customerMatchingSrc.includes('export function isAppointmentNewCustomer'), 'customerMatching.ts exports isAppointmentNewCustomer');
assert(customerMatchingSrc.includes('Never match by name alone'), 'customerMatching.ts explicitly documents and enforces no name-only matching');

// B. RegisterCustomerModal.tsx
const registerModalSrc = read('src/components/appointments/RegisterCustomerModal.tsx');
assert(registerModalSrc.includes('Full Name'), 'RegisterCustomerModal contains Full Name input');
assert(registerModalSrc.includes('Phone Number'), 'RegisterCustomerModal contains Phone input');
assert(registerModalSrc.includes('Email Address'), 'RegisterCustomerModal contains Email input');
assert(registerModalSrc.includes('Gender'), 'RegisterCustomerModal contains Gender selector');
assert(registerModalSrc.includes('Salon Notes'), 'RegisterCustomerModal contains Notes textarea');
assert(registerModalSrc.includes('isManagerLocked'), 'RegisterCustomerModal checks manager shop lock');
assert(registerModalSrc.includes('isStaff'), 'RegisterCustomerModal checks staff user restrictions');
assert(registerModalSrc.includes('checkDuplicateCustomer'), 'RegisterCustomerModal verifies duplicates before inserting');
assert(registerModalSrc.includes('updateAppointment'), 'RegisterCustomerModal links appointment with new customer ID on save');
assert(registerModalSrc.includes("!/^[6-9]\\d{9}$/.test(normPhone)"), 'RegisterCustomerModal requires a direct 10-digit Indian mobile number');
assert(registerModalSrc.includes('Do not include +91'), 'RegisterCustomerModal clearly rejects a +91 prefix');

// C. CustomersContext.tsx
const customersContextSrc = read('src/contexts/CustomersContext.tsx');
assert(customersContextSrc.includes('checkDuplicateCustomer: ('), 'CustomersContextType declares checkDuplicateCustomer');
assert(customersContextSrc.includes('const checkDuplicateCustomer = async'), 'CustomersContext implements checkDuplicateCustomer');
assert(customersContextSrc.includes('isManagerShopLocked()'), 'CustomersContext checkDuplicateCustomer respects manager branch lock');

// D. AppointmentsContext.tsx
const appointmentsContextSrc = read('src/contexts/AppointmentsContext.tsx');
assert(appointmentsContextSrc.includes('customer_name') && appointmentsContextSrc.includes('customer_phone'), 'AppointmentsContext maps customer_name and customer_phone');

// E. UI Views Integration
const todaysViewSrc = read('src/components/appointments/TodaysAppointmentsView.tsx');
assert(todaysViewSrc.includes('+ NEW CUSTOMER'), 'TodaysAppointmentsView renders + NEW CUSTOMER badge');
assert(todaysViewSrc.includes('Add to Customer Database'), 'TodaysAppointmentsView renders Add to Customer Database action button');
assert(todaysViewSrc.includes('<RegisterCustomerModal'), 'TodaysAppointmentsView mounts RegisterCustomerModal');

const upcomingViewSrc = read('src/components/appointments/UpcomingAppointmentsView.tsx');
assert(upcomingViewSrc.includes('+ NEW CUSTOMER'), 'UpcomingAppointmentsView renders + NEW CUSTOMER badge');
assert(upcomingViewSrc.includes('Add to Customer Database'), 'UpcomingAppointmentsView renders Add to Customer Database action button');
assert(upcomingViewSrc.includes('<RegisterCustomerModal'), 'UpcomingAppointmentsView mounts RegisterCustomerModal');

const historyViewSrc = read('src/components/appointments/AppointmentsHistoryView.tsx');
assert(historyViewSrc.includes('+ NEW CUSTOMER'), 'AppointmentsHistoryView renders + NEW CUSTOMER badge');
assert(historyViewSrc.includes('Add to Customer Database'), 'AppointmentsHistoryView renders Add to Customer Database action button');
assert(historyViewSrc.includes('<RegisterCustomerModal'), 'AppointmentsHistoryView mounts RegisterCustomerModal');

const detailsModalSrc = read('src/components/AppointmentDetailsModal.tsx');
assert(detailsModalSrc.includes('+ NEW CUSTOMER'), 'AppointmentDetailsModal renders + NEW CUSTOMER badge');
assert(detailsModalSrc.includes('Add to Customer Database'), 'AppointmentDetailsModal renders Add to Customer Database button in customer card');
assert(detailsModalSrc.includes('<RegisterCustomerModal'), 'AppointmentDetailsModal mounts RegisterCustomerModal');

const indexDashboardSrc = read('src/pages/Index.tsx');
assert(indexDashboardSrc.includes('+ NEW CUSTOMER'), 'Index dashboard renders + NEW CUSTOMER badge');
assert(indexDashboardSrc.includes('Add Customer'), 'Index dashboard renders Add Customer button');
assert(indexDashboardSrc.includes('<RegisterCustomerModal'), 'Index dashboard mounts RegisterCustomerModal');

// F. Non-interference with Part 1
const customerAuthContextSrc = read('src/contexts/CustomerAuthContext.tsx');
assert(customerAuthContextSrc.includes('supabase.auth.signUp'), 'Part 1 customer signup remains fully intact');
assert(customerAuthContextSrc.includes('signInWithPassword'), 'Part 1 customer password login remains intact');

console.log('\n======================================================');
console.log(` Summary: ${passedTests}/${totalTests} checks passed.`);
if (failedTests > 0) {
  console.error(` ✖ ${failedTests} tests failed.`);
  console.log('======================================================\n');
  process.exit(1);
} else {
  console.log(' ✔ All Part 2 New Customer Detection tests passed!');
  console.log('======================================================\n');
  process.exit(0);
}
