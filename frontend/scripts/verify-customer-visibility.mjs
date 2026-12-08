#!/usr/bin/env node

/**
 * ApplePai CRM: Customer Visibility & Registration Sync Verification Suite
 *
 * Verifies:
 * 1. Migration 20261026_customer_registration_sync.sql:
 *    - Database trigger handle_customer_auth_sync on auth.users
 *    - Authenticated, self-scoped security-definer RPC sync_customer_signup_profile
 *    - Hardened ownership-only customer synchronization
 *    - Conflict-safe backfill into the configured Main Branch
 *    - Realtime publication on public.customers
 * 2. CustomerAuthContext:
 *    - Signup defers synchronization to the auth.users trigger
 *    - Hardened ensureProfile defaults
 *    - Custom event dispatch for saloniq_customer_registered
 * 3. CustomersContext:
 *    - Live Realtime subscription (INSERT, UPDATE, DELETE)
 *    - Window event listener for registration events
 *    - Non-colliding customer merging with database priority
 *    - Shop isolation compliance
 *    - refreshCustomers exposure
 * 4. Customers.tsx UI:
 *    - Email display on both grid and list customer cards
 *    - Search filter across name, phone, and email
 *    - Configured Main Branch public catalog alignment
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendRoot, '..');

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
console.log(' ApplePai CRM: Customer Visibility & Registration Sync');
console.log('======================================================\n');

// 1. Database Migration File Integrity
console.log('--- 1. Database Migration Verification ---');
const migrationPath = path.resolve(repoRoot, 'supabase/migrations/20261026_customer_registration_sync.sql');
assert(fs.existsSync(migrationPath), 'Migration 20261026_customer_registration_sync.sql exists');

const migrationSql = fs.readFileSync(migrationPath, 'utf8');

assert(
  migrationSql.includes('handle_customer_auth_sync()') &&
  migrationSql.includes('trg_customer_auth_sync') &&
  migrationSql.includes('on auth.users'),
  'Defines handle_customer_auth_sync trigger on auth.users'
);

assert(
  migrationSql.includes('sync_customer_signup_profile(') &&
  migrationSql.includes('security definer') &&
  migrationSql.includes('grant execute on function public.sync_customer_signup_profile') &&
  migrationSql.includes('auth.uid() <> p_auth_user_id') &&
  migrationSql.includes('to authenticated') &&
  !migrationSql.includes('to anon, authenticated'),
  'Creates a self-scoped security-definer RPC granted only to authenticated users'
);

assert(
  migrationSql.includes('revoke all on function public.handle_customer_auth_sync() from anon, authenticated') &&
  migrationSql.includes('revoke all on function public.sync_customer_signup_profile(uuid, text, text, text, text, date) from anon') &&
  migrationSql.includes('revoke all on function public.upsert_current_customer_profile(text, text, text, date) from anon'),
  'Explicitly removes anonymous execution from customer synchronization functions'
);

assert(
  migrationSql.includes('coalesce(auth.jwt() ->> \'email\', (select email from auth.users where id = current_user_id))'),
  'Hardens upsert_current_customer_profile to fallback to auth.users.email'
);

assert(
  !migrationSql.includes('and auth_user_id is null') &&
  !migrationSql.includes('and c.auth_user_id is null') &&
  !/lower\([^\n]*email[^\n]*\)\s*=\s*(user_email|normalized_email|current_email|lower\(u\.email\))/i.test(migrationSql),
  'Does not link an unowned historical customer by matching email'
);

assert(
  !/regexp_replace\([^\n]*phone[^\n]*\)\s*=\s*(normalized_phone|c_norm_phone)/i.test(migrationSql),
  'Does not link an unowned historical customer by matching phone'
);

assert(
  migrationSql.includes('where auth_user_id = new.id') &&
  migrationSql.includes('where c.auth_user_id = auth.uid()') &&
  migrationSql.includes('where c.auth_user_id = current_user_id') &&
  migrationSql.includes('where auth_user_id = u.id'),
  'Reuses customer rows only through an exact Auth user ownership match'
);

assert(
  migrationSql.includes('from auth.users where id = auth.uid()') &&
  migrationSql.includes('auth.uid() <> p_auth_user_id'),
  'Derives RPC identity and email from the authenticated Auth user'
);

assert(
  migrationSql.includes('exception when unique_violation') &&
  migrationSql.includes('requires manual reconciliation'),
  'Handles concurrent retries idempotently and fails contact conflicts closed'
);

assert(
  !migrationSql.includes('auth_user_id <>') &&
  !migrationSql.includes('auth_user_id !=') &&
  migrationSql.includes('and auth_user_id = auth.uid()'),
  'Cannot reassign a customer already owned by another Auth user'
);

assert(
  migrationSql.includes('Historical rows with') &&
  migrationSql.includes('left') &&
  migrationSql.includes('manual reconciliation'),
  'Preserves ambiguous historical records for manual reconciliation'
);

assert(
  migrationSql.includes('insert into public.customers') &&
  migrationSql.includes('target_shop_id := public.resolve_public_catalog_shop_id()') &&
  !migrationSql.includes('target_shop_id := 1'),
  'Creates missing profiles only in the authoritative configured Main Branch'
);

assert(
  !migrationSql.includes('delete from public.customers') &&
  !migrationSql.includes('update public.appointments') &&
  !migrationSql.includes('update public.store_orders'),
  'Does not delete historical customers or rewrite appointment/order ownership'
);

assert(
  !migrationSql.includes('p_shop_id') &&
  migrationSql.includes('auth.uid() <> p_auth_user_id') &&
  migrationSql.includes('Internal team accounts cannot create customer profiles'),
  'Rejects caller-selected shops, foreign identities, and internal role identities'
);

assert(
  migrationSql.includes('resolve_public_catalog_shop_id()'),
  'Resolves target shop via resolve_public_catalog_shop_id()'
);

assert(
  migrationSql.includes('auth.users') &&
  migrationSql.includes('public.customers') &&
  migrationSql.includes("raw_user_meta_data->>'account_type'") &&
  migrationSql.includes("= 'customer'") &&
  migrationSql.includes('target_shop'),
  'Backfills only explicit customer Auth identities into the configured Main Branch'
);

assert(
  migrationSql.includes('alter publication supabase_realtime add table public.customers'),
  'Adds public.customers to supabase_realtime publication'
);

// 2. CustomerAuthContext Verification
console.log('\n--- 2. CustomerAuthContext Flow Verification ---');
const customerAuthContextPath = path.resolve(frontendRoot, 'src/contexts/CustomerAuthContext.tsx');
assert(fs.existsSync(customerAuthContextPath), 'CustomerAuthContext.tsx exists');

const customerAuthCode = fs.readFileSync(customerAuthContextPath, 'utf8');

assert(
  !customerAuthCode.includes('sync_customer_signup_profile') &&
  customerAuthCode.includes('supabase.auth.signUp'),
  'signUp relies on the database auth.users trigger instead of an anonymous profile RPC'
);

assert(
  customerAuthCode.includes('saloniq_customer_registered'),
  'signUp dispatches saloniq_customer_registered window event'
);

assert(
  customerAuthCode.includes('ensureProfile') &&
  customerAuthCode.includes('normalizedPhone') &&
  !customerAuthCode.includes("normalizedPhone = '9999999999'") &&
  customerAuthCode.includes('if (!customerProfile)'),
  'Profile synchronization rejects invalid phones and OTP success requires a real profile'
);

// 3. CustomersContext Live Data & Realtime Verification
console.log('\n--- 3. CustomersContext Live Data & Realtime ---');
const customersContextPath = path.resolve(frontendRoot, 'src/contexts/CustomersContext.tsx');
assert(fs.existsSync(customersContextPath), 'CustomersContext.tsx exists');

const customersContextCode = fs.readFileSync(customersContextPath, 'utf8');

assert(
  customersContextCode.includes('subscribeTableRefresh(') &&
  customersContextCode.includes("['customers', 'appointments', 'tally_items', 'store_orders']"),
  'Subscribes to customer and business-record changes'
);

assert(
  customersContextCode.includes('saloniq_customer_registered') &&
  customersContextCode.includes('window.addEventListener(\'saloniq_customer_registered\''),
  'Listens for saloniq_customer_registered events to reload customers'
);

assert(
  customersContextCode.includes('refreshCustomers') &&
  customersContextCode.includes('refreshCustomers: loadCustomers'),
  'Exposes refreshCustomers helper on CustomersContext'
);

assert(
  customersContextCode.includes('setCustomers(fetched)') &&
  customersContextCode.includes('request!==loadVersion.current'),
  'Replaces stale customer snapshots without retaining demo or deleted records'
);

// 4. Customers Page UI Verification
console.log('\n--- 4. Customers Page UI Verification ---');
const customersPagePath = path.resolve(frontendRoot, 'src/pages/Customers.tsx');
assert(fs.existsSync(customersPagePath), 'Customers.tsx exists');

const customersPageCode = fs.readFileSync(customersPagePath, 'utf8');

assert(
  customersPageCode.includes('Mail') &&
  customersPageCode.includes('customer.email'),
  'Imports Mail icon and displays customer.email in card views'
);

assert(
  customersPageCode.includes('customer.email.toLowerCase().includes(searchTerm.toLowerCase())'),
  'Search filter searches customer email in addition to name and phone'
);

assert(
  customersPageCode.includes('formatPhoneNumber(customer.phone)'),
  'Formats customer phone to clean Indian standard'
);

// Summary
console.log('\n======================================================');
console.log(` Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
console.log('======================================================\n');

if (failedTests > 0) {
  process.exit(1);
} else {
  console.log('\x1b[32m✔ All customer visibility & registration sync checks passed successfully!\x1b[0m\n');
}
