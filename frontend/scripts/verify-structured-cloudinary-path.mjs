import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../server-api/cloudinaryPath.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {};
const env = { CLOUDINARY_BUSINESS_SLUG: 'applepai', CLOUDINARY_ENVIRONMENT: 'production' };
new Function('exports', 'require', 'process', output)(exports, require, { env });

const recordId = '11111111-1111-4111-8111-111111111111';
const target = exports.buildStructuredCloudinaryTarget({ tableName: 'hero_banners', recordId, assetRole: 'desktop' });
assert.equal(target.folder, `applepai/production/hero_banners/${recordId}/desktop`);
assert.equal(exports.buildStructuredCloudinaryTarget({ tableName: 'site_assets', recordId, assetRole: 'image' }).folder, `applepai/production/site_assets/${recordId}/image`);
assert.match(target.publicId, new RegExp(`^${recordId}_desktop_[0-9a-f-]{36}$`));
assert.throws(() => exports.buildStructuredCloudinaryTarget({ tableName: 'hero_banners', recordId, assetRole: 'profile' }), /role is not allowlisted/);
assert.throws(() => exports.buildStructuredCloudinaryTarget({ tableName: 'unknown', recordId, assetRole: 'image' }), /table is not allowlisted/);
assert.throws(() => exports.buildStructuredCloudinaryTarget({ tableName: 'staff_members', recordId: 'not-a-uuid', assetRole: 'profile' }), /valid UUID/);
assert.equal(exports.buildStructuredCloudinaryTarget({ tableName: 'business_profile', recordId: 'singleton', assetRole: 'logo' }).folder, 'applepai/production/business_profile/singleton/logo');
assert.throws(() => exports.buildStructuredCloudinaryTarget({ tableName: 'business_profile', recordId, assetRole: 'logo' }), /singleton/);

env.CLOUDINARY_ENVIRONMENT = 'invalid';
assert.throws(() => exports.buildStructuredCloudinaryTarget({ tableName: 'staff_members', recordId, assetRole: 'profile' }), /environment/i);

console.log('Structured Cloudinary path checks passed.');
