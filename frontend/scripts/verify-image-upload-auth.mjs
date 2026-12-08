import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/services/cloudinaryUploadService.ts', import.meta.url), 'utf8');
let token = null;
let uploadedFile = null;
let responseUrl = 'https://res.cloudinary.com/wnxreq2w/image/upload/v1/test.webp';
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports, console, FormData, Error,
  require: name => {
    if (name === '@/config/runtime') return { apiBaseUrl: '/api' };
    if (name === '@/services/crmSession') return { resolveCrmSession: async () => token ? { token } : null };
    if (name === '@/lib/supabase') return { supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } };
    if (name === '@/services/cloudinaryUrl') return { isSalonCloudinaryUrl: value => value.startsWith('https://res.cloudinary.com/wnxreq2w/') };
    if (name === '@/services/imageUploadPolicy') return { imageKindForFolder: () => 'product', prepareImage: async file => file };
    throw new Error(`Unexpected dependency: ${name}`);
  },
  fetch: async (_url, options) => {
    uploadedFile = options.body.get('file');
    assert.equal(options.headers.Authorization, 'Bearer valid-token');
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: { secure_url: responseUrl } }) };
  },
});

const file = new File(['image'], 'photo.webp', { type: 'image/webp' });
await assert.rejects(() => exports.uploadImageToCloudinary(null, 'saloniq/admin/products', 'product'), /No file/);
await assert.rejects(() => exports.uploadImageToCloudinary(new File(['html'], 'bad.html', { type: 'text/html' }), 'saloniq/admin/products', 'product'), /JPEG, PNG, WebP/);
await assert.rejects(() => exports.uploadImageToCloudinary(file, 'saloniq/admin/products', 'product'), /signed-in session/);
token = 'valid-token';
assert.equal(await exports.uploadImageToCloudinary(file, 'saloniq/admin/products', 'product'), responseUrl);
assert.equal(uploadedFile.type, 'image/webp');
responseUrl = 'https://example.test/image.webp';
await assert.rejects(() => exports.uploadImageToCloudinary(file, 'saloniq/admin/products', 'product'), /upload failed/);
console.log('Isolated image upload checks passed: authorization, file type, confirmed Cloudinary URL.');
