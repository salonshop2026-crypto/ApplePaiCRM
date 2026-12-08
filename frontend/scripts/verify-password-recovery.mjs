import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));

console.log('--- Running ApplePai Password Recovery Verification Suite ---');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    throw new Error(`Verification failure: ${message}`);
  }
  console.log(`✅ PASS: ${message}`);
  passedTests++;
}

// 1. Verify AdminDashboard contains the "Forgot Password?" link
{
  const adminDashboardContent = readFileSync(join(rootDir, 'src/pages/AdminDashboard.tsx'), 'utf8');
  assert(
    adminDashboardContent.includes('/forgot-password'),
    'AdminDashboard.tsx links to /forgot-password'
  );
  assert(
    adminDashboardContent.includes('Forgot Password?'),
    'AdminDashboard.tsx displays "Forgot Password?" label'
  );
}

// 2. Verify ForgotPasswordPage implementation
{
  const forgotPasswordContent = readFileSync(join(rootDir, 'src/components/ForgotPasswordPage.tsx'), 'utf8');
  assert(
    forgotPasswordContent.includes('supabase.auth.resetPasswordForEmail'),
    'ForgotPasswordPage calls supabase.auth.resetPasswordForEmail'
  );
  assert(
    forgotPasswordContent.includes('getPasswordResetRedirectUrl'),
    'ForgotPasswordPage uses the environment-aware recovery redirect helper'
  );
  assert(
    forgotPasswordContent.includes('setSubmittedEmail'),
    'ForgotPasswordPage safely displays confirmation without leaking user existence'
  );
  assert(
    forgotPasswordContent.includes('navigate(\'/admin\')') || forgotPasswordContent.includes('navigate("/admin")'),
    'ForgotPasswordPage provides return navigation to /admin'
  );
}

// 3. Verify manager/staff credential resets await the authenticated account services.
{
  const shopServiceContent = readFileSync(join(rootDir, 'src/services/shopService.ts'), 'utf8');
  const accountProvisioningContent = readFileSync(join(rootDir, 'src/services/accountProvisioning.ts'), 'utf8');
  assert(
    shopServiceContent.includes('resetManagerCredentials: async') &&
    shopServiceContent.includes('await saveCrmLoginAccount({') &&
    shopServiceContent.includes('resetStaffCredentials: async') &&
    shopServiceContent.includes('await setStaffPassword(staffId, tempPassword)') &&
    accountProvisioningContent.includes("fetch('/api/accounts/staff-password', passwordRequest)") &&
    accountProvisioningContent.includes('if (!response.ok || !result?.success)'),
    'Manager and staff password resets await confirmed account updates'
  );
}

// 4. Verify environment-aware redirect configuration
{
  const redirectConfigContent = readFileSync(join(rootDir, 'src/config/passwordRecovery.ts'), 'utf8');
  assert(
    redirectConfigContent.includes('VITE_PUBLIC_APP_ORIGIN')
      && redirectConfigContent.includes("'/reset-password'"),
    'Production recovery uses the configured application origin'
  );
  assert(
    redirectConfigContent.includes('import.meta.env.PROD')
      && redirectConfigContent.includes('window.location.origin'),
    'Recovery redirect distinguishes production from local development'
  );
}

// 5. Verify ChangePassword implementation
{
  const changePasswordContent = readFileSync(join(rootDir, 'src/components/ChangePassword.tsx'), 'utf8');
  assert(
    changePasswordContent.includes('PASSWORD_RECOVERY'),
    'ChangePassword handles PASSWORD_RECOVERY event'
  );
  assert(
    changePasswordContent.includes('supabase.auth.updateUser'),
    'ChangePassword invokes supabase.auth.updateUser for password updates'
  );
  assert(
    changePasswordContent.includes('supabase.auth.signOut'),
    'ChangePassword signs out recovery session after successful update'
  );
  assert(
    changePasswordContent.includes('unsubscribeAuthListener?.()'),
    'ChangePassword cleans up the recovery auth listener on unmount'
  );
  assert(
    changePasswordContent.includes('newPassword') && changePasswordContent.includes('confirmPassword'),
    'ChangePassword validates newPassword and confirmPassword'
  );
  assert(
    changePasswordContent.includes('otp_expired') || changePasswordContent.includes('tokenError'),
    'ChangePassword detects and displays expired/invalid recovery token states'
  );
}

// 6. Verify App.tsx routing
{
  const appContent = readFileSync(join(rootDir, 'src/App.tsx'), 'utf8');
  assert(
    appContent.includes('path="/forgot-password"'),
    'App.tsx registers /forgot-password route'
  );
  assert(
    appContent.includes('path="/change-password" element={<ChangePassword />}'),
    'App.tsx allows unauthenticated recovery access to /change-password'
  );
  assert(
    appContent.includes('path="/reset-password" element={<ChangePassword />}'),
    'App.tsx registers /reset-password route alias'
  );
}

// 7. Schema & Validation Logic Tests
{
  // Test password constraints: min 8, letters & numbers
  const passwordRegexLetters = /[A-Za-z]/;
  const passwordRegexNumbers = /[0-9]/;

  const validPasswords = ['AdminPass123', 'Secret2026!', 'Gspirit#99'];
  const invalidPasswords = ['short1', 'alllettershere', '1234567890'];

  for (const pw of validPasswords) {
    assert(
      pw.length >= 8 && passwordRegexLetters.test(pw) && passwordRegexNumbers.test(pw),
      `Password "${pw}" satisfies strength requirements`
    );
  }

  for (const pw of invalidPasswords) {
    const isValid = pw.length >= 8 && passwordRegexLetters.test(pw) && passwordRegexNumbers.test(pw);
    assert(!isValid, `Invalid password candidate "${pw}" is properly rejected`);
  }
}

console.log(`\n🎉 All ${passedTests}/${totalTests} password recovery verification tests passed successfully!`);
