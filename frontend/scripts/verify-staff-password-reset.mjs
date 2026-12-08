import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../server-api/provisionAccount.ts', import.meta.url), 'utf8');
let staff = { id: 'staff-1', name: 'Legacy Staff', phone_number: '9876543210', user_name: '9876543210', shop_id: 2, profile_user_id: null };
let profile = null;
let linked = false;
let updated = null;
let created = null;
let deleted = null;
let linkFailure = false;
const client = {
  auth: { admin: {
    createUser: async input => { created = input; return { data: { user: { id: 'auth-1' } }, error: null }; },
    deleteUser: async id => { deleted = id; return { error: null }; },
    updateUserById: async (id, input) => { updated = { id, ...input }; return { error: null }; },
    getUserById: async id => ({ data: { user: { id } }, error: null }),
  } },
  from: table => ({
    select: () => {
      const q = {
        eq: () => q, neq: () => q, limit: () => Promise.resolve({ data: table === 'profiles' ? (profile ? [profile] : []) : [], error: null }),
        maybeSingle: async () => ({ data: table === 'staff_members' ? staff : null, error: null }),
      };
      return q;
    },
    insert: async payload => { profile = payload; return { error: null }; },
    update: payload => {
      const q = { eq: () => q, is: () => q, select: () => q,
        maybeSingle: async () => {
          if (linkFailure) return { data: null, error: new Error('link failed') };
          staff = { ...staff, ...payload }; linked = true;
          return { data: { id: staff.id }, error: null };
        } };
      return q;
    },
  }),
};
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports, Request, Response, URL, Error,
  process: { env: { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-secret' } },
  require: name => name === '@supabase/supabase-js' ? { createClient: () => client } : require(name),
});
const request = password => new Request('https://fixture.test/api/accounts/staff-password', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staffId: 'staff-1', password }),
});
assert.equal((await exports.resetStaffPassword(request('new-password-1'), { role: 'STAFF' })).status, 403);
assert.equal((await exports.resetStaffPassword(request('short'), { role: 'ADMIN' })).status, 400);
assert.equal((await exports.resetStaffPassword(request('new-password-1'), { role: 'ADMIN' })).status, 200);
assert.equal(created.password, 'new-password-1');
assert.equal(profile.phone_number, '9876543210');
assert.equal(profile.role, 'STAFF');
assert.equal(linked, true);
assert.equal(staff.profile_user_id, 'auth-1');
assert.deepEqual(updated, { id: 'auth-1', password: 'new-password-1' });
created = null;
assert.equal((await exports.resetStaffPassword(request('new-password-2'), { role: 'ADMIN' })).status, 200);
assert.equal(created, null, 'linked staff must reuse its Auth account');
assert.equal(updated.password, 'new-password-2');
staff = { ...staff, profile_user_id: null };
profile = null;
linked = false;
linkFailure = true;
assert.equal((await exports.resetStaffPassword(request('new-password-3'), { role: 'ADMIN' })).status, 409);
assert.equal(deleted, 'auth-1', 'failed staff link rolls back the new Auth account');
console.log('Staff password reset checks passed: authorization, legacy account creation, linked reset, rollback.');
