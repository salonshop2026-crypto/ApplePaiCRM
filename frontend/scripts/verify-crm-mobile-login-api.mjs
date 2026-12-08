import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../server-api/handler.ts', import.meta.url), 'utf8');
const exports = {};
let passwordAccepted = true;
let profileFound = true;
let lastCredentials;
const profileId = '11111111-1111-4111-8111-111111111111';
const serviceClient = {
  from(table) {
    assert.equal(table, 'profiles');
    return {
      select() { return this; }, eq(column, value) { assert.equal(column, 'phone_number'); assert.equal(value, '8845451212'); return this; },
      in() { return this; }, async limit() { return { data: profileFound ? [{ id: profileId, email: 'manager@example.test', role: 'MANAGER', shop_id: 2, is_active: true }] : [], error: null }; },
    };
  },
};
const authClient = {
  auth: {
    async signInWithPassword(credentials) {
      lastCredentials = credentials;
      return passwordAccepted
        ? { data: { user: { id: profileId }, session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null }
        : { data: { user: null, session: null }, error: { code: 'invalid_credentials' } };
    },
  },
};
const mockRequire = name => name === '@supabase/supabase-js'
  ? { createClient: (_url, key) => key === 'service-key' ? serviceClient : authClient }
  : name.includes('provisionAccount') ? { provisionAccount() {}, resetStaffPassword() {} }
  : name.includes('cloudinaryPath') ? { buildStructuredCloudinaryTarget() {} }
  : require(name);
new Function('exports', 'require', 'process', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(
  exports, mockRequire, { env: { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-key', SUPABASE_ANON_KEY: 'anon-key', NODE_ENV: 'production', API_ALLOWED_ORIGINS: 'https://admin.applepai.example,https://manager.applepai.example,https://staff.applepai.example' } },
);
const signIn = (url = 'https://fixture.test/api/auth/mobile-login') => exports.handleApi(new Request(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://manager.applepai.example' },
  body: JSON.stringify({ phone: '+918845451212', password: 'sample-password' }),
}));
for (const role of ['manager', 'staff']) {
  const roleResponse = await exports.handleApi(new Request('https://fixture.test/api/health?crm-mobile-login=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${role}.applepai.example` },
    body: JSON.stringify({ phone: '+918845451212', password: 'sample-password' }),
  }));
  assert.equal(roleResponse.status, 200, `${role} PWA origin can reach mobile login`);
}
let response = await signIn();
assert.equal(response.status, 200);
assert.deepEqual(lastCredentials, { email: 'manager@example.test', password: 'sample-password' });
assert.deepEqual((await response.json()).data, { access_token: 'access-token', refresh_token: 'refresh-token' });
// Vercel supplies parsed JSON as req.body; it must reach the login handler.
const invokeVercel = async (body, contentType = 'application/json') => {
  const headers = {};
  let output = '';
  const res = {
    statusCode: 200,
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
    end(value) { output = value; },
  };
  await exports.default({
    method: 'POST',
    url: '/api/auth/mobile-login',
    headers: { 'content-type': contentType, host: 'applepai.example', origin: 'https://applepai.example' },
    body,
  }, res);
  return { status: res.statusCode, body: JSON.parse(output), headers };
};
let hosted = await invokeVercel({ phone: '+918845451212', password: 'sample-password' });
assert.equal(hosted.status, 200, 'Parsed JSON from Vercel reaches mobile login');
assert.equal(hosted.body.data.access_token, 'access-token');
hosted = await invokeVercel({ phone: '+918845451212', password: 'sample-password' }, 'multipart/form-data; boundary=test');
assert.equal(hosted.status, 400, 'Parsed multipart bodies are still rejected');
response = await signIn('https://fixture.test/api/health?crm-mobile-login=1');
assert.equal(response.status, 200, 'The deployed concrete API function accepts the mobile login fallback');
response = await exports.handleApi(new Request('https://fixture.test/api/health?crm-account=1', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://fixture.test' },
  body: '{}',
}));
assert.equal(response.status, 401, 'The manager password reset fallback reaches the authenticated account handler');
response = await exports.handleApi(new Request('https://fixture.test/api/health?staff-password=1', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://fixture.test' },
  body: '{}',
}));
assert.equal(response.status, 401, 'The staff password reset fallback reaches the authenticated handler');
for (const [role, route] of [['admin', 'crm-account'], ['admin', 'staff-password']]) {
  response = await exports.handleApi(new Request(`https://fixture.test/api/health?${route}=1`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `https://${role}.applepai.example` },
    body: '{}',
  }));
  assert.equal(response.status, 401, `Admin PWA origin reaches ${route} authentication`);
}
passwordAccepted = false;
response = await signIn();
assert.equal(response.status, 401);
assert.equal((await response.json()).error, 'Invalid mobile number or password.');
profileFound = false;
response = await signIn();
assert.equal(response.status, 401);
assert.equal((await response.json()).error, 'Invalid mobile number or password.');
console.log('CRM mobile login API checks passed.');
