import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../server-api/provisionAccount.ts', import.meta.url), 'utf8');
let adminCount = 2;
let failStaffInsert = false;
let createdAuth = null;
let savedProfile = null;
let deletedAuth = null;
let savedStaff = null;
const client = {
  auth: { admin: {
    createUser: async input => { createdAuth = input; return { data: { user: { id: 'new-user' } }, error: null }; },
    deleteUser: async id => { deletedAuth = id; return { error: null }; },
    updateUserById: async () => ({ error: null }),
  } },
  from: table => ({
    select: (_columns, options) => {
      if (table === 'profiles' && options?.count === 'exact') {
        const query = { eq: () => query, then: resolve => resolve({ count: adminCount, error: null }) };
        return query;
      }
      return { eq: () => ({ maybeSingle: async () => ({ data: { id: 1, profile_user_id: 'new-user' }, error: null }) }) };
    },
    insert: payload => {
      if (table === 'profiles') { savedProfile = payload; return Promise.resolve({ error: null }); }
      savedStaff = payload;
      return { select: () => ({ single: async () => failStaffInsert
        ? { data: null, error: new Error('staff insert failed') }
        : { data: { id: 'staff-1' }, error: null } }) };
    },
  }),
};
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports, Request, Response, URL, Error,
  process: { env: { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-secret' } },
  require: name => name === '@supabase/supabase-js' ? { createClient: () => client } : require(name),
});
const request = input => new Request('https://fixture.test/api/accounts/provision', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
});
const staffInput = { type: 'STAFF', name: 'Staff Member', email: 'staff@example.test', phone: '9876543210',
  password: 'secure-staff-password', shopId: 2, designation: 'Stylist' };
assert.equal((await exports.provisionAccount(request(staffInput), { role: 'STAFF', id: 'staff' })).status, 403);
assert.equal((await exports.provisionAccount(request(staffInput), { role: 'ADMIN', id: 'admin' })).status, 201);
assert.equal(createdAuth.phone, '+919876543210');
assert.equal(savedProfile.user_name, '9876543210');
assert.equal(savedStaff.user_name, '9876543210');
assert.equal(savedStaff.profile_user_id, 'new-user');
assert.equal(savedProfile.password, undefined);
assert.equal(savedStaff.password, undefined);
adminCount = 3;
assert.equal((await exports.provisionAccount(request({ ...staffInput, type: 'ADMIN' }), { role: 'ADMIN', id: 'admin' })).status, 409);
failStaffInsert = true;
assert.equal((await exports.provisionAccount(request(staffInput), { role: 'ADMIN', id: 'admin' })).status, 409);
assert.equal(deletedAuth, 'new-user', 'A failed staff save removes the new Auth account');
console.log('Account provisioning checks passed: admin guard, mobile identity, limit, rollback, no password persistence.');
