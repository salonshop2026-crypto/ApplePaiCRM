import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const read = file => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
const source = read('services/crmSession.ts');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
let tests = 0;
async function resolve(options = {}) {
  const calls = [];
  const identity = { id: 'verified-user', email: 'real@example.com', user_metadata: { role: 'ADMIN' } };
  const session = { access_token: 'verified-access-token', user: identity, expires_at: Date.now() / 1000 + 3600 };
  const profile = { id: identity.id, role: 'ADMIN', is_active: true, user_name: 'real', full_name: 'Real Admin', photo_url: 'https://example.com/admin.jpg', ...options.profile };
  const exports = {};
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session: options.noSession ? null : { ...session, ...options.session } }, error: options.sessionError }),
      getUser: async token => { calls.push(['getUser', token]); return { data: { user: options.wrongIdentity ? { id: 'another-user' } : identity }, error: options.identityError }; },
    },
    from: table => {
      const filters = [];
      calls.push([table, filters]);
      const query = { select: () => query, eq: (key, value) => { filters.push([key, value]); return query; },
        maybeSingle: async () => ({ data: table === 'profiles' ? options.noProfile ? null : profile
          : options.noAssignment ? null : table === 'shops' ? { id: 2 } : { id: 'staff-2', name: 'Stylist', shop_id: 2 }, error: options.databaseError }) };
      return query;
    },
  };
  vm.runInNewContext(compiled, { exports, require: () => ({ supabase, isSupabaseConfigured: !options.unconfigured }) });
  return { result: await exports.resolveCrmSession(), calls };
}
for (const options of [{ unconfigured: true }, { noSession: true }, { wrongIdentity: true }, { noProfile: true },
  { profile: { is_active: false } }, { profile: { is_active: null } }, { profile: { role: 'CUSTOMER' } },
  { profile: { role: 'MANAGER' } }, { profile: { role: 'STAFF', shop_id: -1 } },
  { profile: { role: 'STAFF', shop_id: 'invalid' } }, { session: { expires_at: 0 } },
  { profile: { role: 'MANAGER', shop_id: 2 }, noAssignment: true },
  { profile: { role: 'STAFF', shop_id: 2 }, noAssignment: true }]) {
  assert.equal((await resolve(options)).result, null); tests++;
}
for (const field of ['identityError', 'sessionError', 'databaseError']) {
  await assert.rejects(() => resolve({ [field]: new Error('Unavailable') }), /Unavailable/); tests++;
}
const admin = await resolve();
assert.equal(admin.result.user.role, 'ADMIN');
assert.equal(admin.result.user.fullName, 'Real Admin', 'The verified profile name hydrates the active CRM user');
assert.equal(admin.result.user.photoUrl, 'https://example.com/admin.jpg', 'The verified profile photo hydrates the active CRM user');
assert.equal(admin.calls[0][0], 'getUser'); tests++;
const manager = await resolve({ profile: { role: 'MANAGER', shop_id: 2 } });
assert.equal(manager.result.user.shopId, 2);
assert.ok(manager.calls.find(call => call[0] === 'shops')[1].some(([key, value]) => key === 'manager_id' && value === 'verified-user')); tests++;
const staff = await resolve({ profile: { role: 'STAFF', shop_id: 2 } });
assert.equal(staff.result.user.staffId, 'staff-2'); tests++;
const injected = await resolve({ profile: { role: 'CUSTOMER' } });
assert.equal(injected.result, null, 'Editable metadata cannot grant ADMIN access'); tests++;
const auth = read('contexts/AuthContext-Loginpage.tsx');
assert.ok(!auth.includes('createMockToken') && !auth.includes('passToTry') && !auth.includes('isKnownAdminDemo'));
assert.ok(!auth.includes("localStorage.getItem('user')"));
assert.ok(auth.includes("fetch('/api/auth/mobile-login'"), 'Mobile CRM login must use the verified server endpoint'); tests++;
assert.ok(auth.includes('refreshUserProfile: checkAndRefreshToken'), 'Profile saves must refresh the shared authenticated user'); tests++;
const profilePage = read('pages/profile.tsx');
assert.ok(profilePage.includes('await refreshUserProfile()'), 'Admin detail saves must synchronize the header identity');
assert.ok(profilePage.includes('saveOwnProfileSettings({'), 'Account settings must use the confirmed Supabase persistence contract'); tests++;
assert.ok(profilePage.includes("select('shop_name, phone_number, email, address')"), 'Shop settings must hydrate every editable persisted field');
assert.ok(profilePage.includes('saveShopSettings({'), 'Shop settings must use the confirmed Supabase persistence contract');
assert.ok(profilePage.includes("new CustomEvent('saloniq_shop_updated'"), 'Shop saves must synchronize the active branch header'); tests++;
assert.ok(profilePage.includes('await changePassword({'), 'Settings password form must call the authenticated password service');
assert.ok(!profilePage.includes('setTimeout(() => {\n      setSavingPassword'), 'Settings must not simulate password changes'); tests++;
const layout = read('components/Layout.tsx');
assert.ok(layout.includes('user?.fullName || user?.staffName || user?.userName'), 'Header must prefer the persisted profile name'); tests++;
assert.ok(layout.includes("addEventListener('saloniq_shop_updated'"), 'Header must react to saved shop names'); tests++;
assert.ok(layout.includes('managerHref: "/manager/settings"'), 'Manager navigation must expose Settings'); tests++;
const settingsPersistence = read('services/settingsPersistence.ts');
assert.ok(settingsPersistence.includes("rpc('save_current_shop_settings'"));
assert.ok(settingsPersistence.includes("rpc('save_own_profile_settings'"), 'Settings writes must be confirmed by secure RPCs'); tests++;
const settingsMigration = fs.readFileSync(new URL('../../supabase/migrations/20261220_settings_persistence_contract.sql', import.meta.url), 'utf8');
assert.ok(settingsMigration.includes('security definer'));
assert.ok(settingsMigration.includes("actor.role not in ('ADMIN', 'MANAGER')"));
assert.ok(settingsMigration.includes('from public, anon'), 'Anonymous callers must not execute Settings writes'); tests++;
const supabaseClient = read('lib/supabase.ts');
assert.ok(supabaseClient.includes('storageKey: `applepai-${supabasePortalScope}-auth`'));
const portalStorage = read('lib/portalAuthStorage.ts');
for (const scope of ['public', 'admin', 'manager', 'staff']) {
  assert.ok(portalStorage.includes(`'${scope}'`), `Missing isolated ${scope} auth scope`);
}
assert.ok(auth.includes("portalCompatibilityKey('user')")); tests++;
const storage = read('services/storageService.ts').split('export async function uploadShowcaseImage')[0];
assert.ok(storage.includes('resolveCrmSession()'));
assert.ok(!storage.includes('user_metadata') && !storage.includes('localStorage.getItem')); tests++;
console.log(`CRM authentication security checks passed: ${tests}/${tests}. No live sign-ins or account changes performed.`);

// Exercise the actual provider's login contract with isolated SDK doubles.
let exposed;
let releaseValidation;
let validation = async () => manager.result;
const loginCalls = [];
const mobileLoginCalls = [];
const passwordUpdateCalls = [];
const loadingTransitions = [];
let removedCachedCredentials = 0;
let stateSlot = 0;
const react = {
  createContext: () => ({ Provider: 'provider' }), createElement: (_, props) => { exposed = props.value; },
  useState: initial => { const slot = stateSlot++; return [initial, value => { if (slot === 1) loadingTransitions.push(value); }]; },
  useCallback: fn => fn, useRef: value => ({ current: value }), useEffect: () => {},
};
const providerExports = {};
vm.runInNewContext(ts.transpileModule(auth, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
} }).outputText, {
  exports: providerExports, console, React: react,
  localStorage: { setItem: () => {}, removeItem: () => { removedCachedCredentials++; }, getItem: () => { throw new Error('Cached identity must not be read'); } },
  require: name => name === 'react' ? react : name === '@/lib/supabase' ? {
    isSupabaseConfigured: true, supabase: { auth: {
      signInWithPassword: async credentials => { loginCalls.push(credentials); return { error: null }; },
      setSession: async session => ({ data: { session }, error: null }),
      updateUser: async updates => { passwordUpdateCalls.push(updates); return { data: { user: { id: 'verified-user' } }, error: null }; },
      getUser: async () => ({ data: { user: { id: 'verified-user' } }, error: null }),
      signOut: async () => {},
    } },
  } : name === '@/services/crmSession' ? { resolveCrmSession: () => validation() }
    : name === '@/utils/phoneLogin' ? { normalizeIndianPhone: value => { const digits=value.replace(/\D/g,''); const local=digits.length===12&&digits.startsWith('91')?digits.slice(2):digits; return /^[6-9]\d{9}$/.test(local)?'+91'+local:null; } }
    : name === '@/lib/portalAuthStorage' ? { portalCompatibilityKey: key => `applepai:manager:${key}` }
    : { setTrustedUserShop: () => {} },
  fetch: async (_url, init) => {
    mobileLoginCalls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ data: { access_token: 'mobile-access', refresh_token: 'mobile-refresh' } }) };
  },
});
providerExports.AuthProvider({ children: null });
const result = await exposed.login(' real@example.com ', ' password with spaces ');
assert.equal(result.success, true);
assert.equal(result.data.role, 'MANAGER', 'Existing login screens receive the verified role');
assert.equal(loginCalls[0].email, 'real@example.com');
assert.equal(loginCalls[0].password, ' password with spaces ', 'Password is never rewritten or trimmed');
assert.equal((await exposed.login('9876543210', 'staff-password')).success, true);
assert.equal(mobileLoginCalls[0].phone, '+919876543210', 'Staff can sign in with their mobile number');
assert.equal((await exposed.login('admin', 'anything')).success, false);
assert.equal(loginCalls.length, 1, 'Bare demo aliases do not become privileged accounts');
const changed = await exposed.changePassword({ userId: 1, oldPassword: 'old-password', newPassword: 'new-password', confirmPassword: 'new-password' });
assert.equal(changed.success, true, 'A verified current password can be replaced');
assert.equal(loginCalls[1].password, 'old-password', 'The current password is re-authenticated without modification');
assert.equal(passwordUpdateCalls[0].password, 'new-password', 'Supabase receives the new password');
assert.equal(loadingTransitions.includes(true), false, 'Sign-in and password changes keep their forms visible instead of switching to a full-screen loader');
validation = async () => { throw new Error('Temporary network failure'); };
const removedBeforeNetworkError = removedCachedCredentials;
assert.equal(await exposed.checkAndRefreshToken(), false);
assert.equal(removedCachedCredentials, removedBeforeNetworkError, 'A transient tab session-check failure must not clear the current login');
validation = () => new Promise(resolve => { releaseValidation = resolve; });
const pending = exposed.login('real@example.com', 'real-password');
for (let i = 0; i < 8 && !releaseValidation; i++) await Promise.resolve();
assert.equal(typeof releaseValidation, 'function');
exposed.logout();
releaseValidation(manager.result);
assert.equal((await pending).success, false, 'An in-flight login cannot undo logout');
console.log('Provider login checks passed: verified role response, exact password, rejected aliases, and logout race.');
