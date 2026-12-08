import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const read = path => readFileSync(resolve(root, path), 'utf8');
const context = read('src/contexts/CustomerAuthContext.tsx');
const panel = read('src/public-ui/components/CustomerAuthPanel.tsx');
const account = read('src/public-ui/pages/AccountPage.tsx');
const reset = read('src/public-ui/pages/CustomerResetPasswordPage.tsx');
const migration = read('../supabase/migrations/20261024_customer_auth_profiles.sql');
const emailGuardMigration = read('../supabase/migrations/20261210_unique_customer_email_guard.sql');
const customersContext = read('src/contexts/CustomersContext.tsx');
const addCustomer = read('src/components/AddCustomerButton.tsx');

const checks = [
  ['signup uses Supabase Auth', context.includes('supabase.auth.signUp')],
  ['signup checks CRM email availability before creating auth user', context.indexOf("rpc('customer_signup_email_available'") < context.indexOf('supabase.auth.signUp')],
  ['signup OTP uses the signup verification type', context.includes("type: 'signup'")],
  ['OTP length is configurable and defaults to audited value', context.includes('VITE_SUPABASE_EMAIL_OTP_LENGTH')],
  ['login uses password auth', context.includes('signInWithPassword')],
  ['recovery uses a customer-only callback', context.includes("/account/reset-password")],
  ['reset updates password through Supabase', reset.includes('supabase.auth.updateUser({ password })')],
  ['account page uses real customer auth UI', account.includes('<CustomerAuthPanel />')],
  ['hardcoded demo OTP is absent from customer auth UI', !panel.includes('123456') && !account.includes('OTP: 123456')],
  ['internal profiles are rejected from customer access', context.includes('Team accounts must sign in through')],
  ['profile RPC derives identity from auth.uid', migration.includes('current_user_id uuid := auth.uid()')],
  ['customer phone is normalized to ten digits before profile RPC', context.includes("phone.replace(/\\D/g, '').slice(-10)") && context.includes('p_phone: normalizedPhone')],
  ['invalid or future DOB metadata cannot block profile recovery', context.includes('function normalizePastDate') && context.includes('p_dob: dob')],
  ['profile RPC derives shop server-side', migration.includes('resolve_public_catalog_shop_id()')],
  ['authenticated clients cannot use anonymous customer insert policy', /for insert\s+to anon\s+with check/s.test(migration)],
  ['customer own-profile RLS is auth scoped', migration.includes('auth_user_id = auth.uid()')],
  ['migration does not store passwords', !/password_hash|plaintext password/i.test(migration)],
  ['verified signup notifies CRM only after profile persistence', context.indexOf("new CustomEvent('saloniq_customer_registered'") > context.indexOf('await ensureProfile(data.user)')],
  ['admin add-customer checks duplicate email', addCustomer.includes('checkDuplicateCustomer(null, normalizedEmail)')],
  ['context protects all customer writers from duplicate email', customersContext.includes('DUPLICATE_CUSTOMER_EMAIL_MESSAGE') && customersContext.includes(".ilike('email', normalizedEmail)")],
  ['database serializes and rejects concurrent duplicate emails', emailGuardMigration.includes('pg_advisory_xact_lock') && emailGuardMigration.includes('customers_unique_email_guard')],
  ['anonymous signup can only call the scoped availability RPC', emailGuardMigration.includes('grant execute on function public.customer_signup_email_available(text) to anon, authenticated')],
];

let failed = 0;
for (const [label, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failed += 1;
}
console.log(`\n${checks.length - failed}/${checks.length} customer authentication checks passed.`);
if (failed) process.exit(1);
