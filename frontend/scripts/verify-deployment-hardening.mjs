import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const frontendRoot = path.resolve(import.meta.dirname, '..');
const repositoryRoot = path.resolve(frontendRoot, '..');
const configs = [
  ['repository', path.join(repositoryRoot, 'vercel.json'), 'npm --prefix frontend ci --include=dev'],
  ['frontend', path.join(frontendRoot, 'vercel.json'), 'npm ci'],
];

const requiredGlobalHeaders = new Map([
  ['Content-Security-Policy', ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "connect-src 'self' https: wss:"]],
  ['Strict-Transport-Security', ['max-age=31536000']],
  ['X-Content-Type-Options', ['nosniff']],
  ['X-Frame-Options', ['DENY']],
  ['Referrer-Policy', ['strict-origin-when-cross-origin']],
  ['Permissions-Policy', ['microphone=()']],
]);

for (const [label, file, installCommand] of configs) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(config.installCommand, installCommand, `${label} deployment must use npm ci`);
  const globalRule = config.headers?.find((rule) => rule.source === '/(.*)');
  assert.ok(globalRule, `${label} deployment needs global security headers`);
  const values = new Map(globalRule.headers.map(({ key, value }) => [key, value]));
  for (const [header, fragments] of requiredGlobalHeaders) {
    assert.ok(values.has(header), `${label} deployment is missing ${header}`);
    for (const fragment of fragments) assert.ok(values.get(header).includes(fragment), `${header} is missing ${fragment}`);
  }
  const assetRule = config.headers.find((rule) => rule.source === '/assets/(.*)');
  assert.equal(assetRule?.headers?.find(({ key }) => key === 'Cache-Control')?.value, 'public, max-age=31536000, immutable');
  const htmlRule = config.headers.find((rule) => rule.source === '/(.*)\\.html');
  assert.equal(htmlRule?.headers?.find(({ key }) => key === 'Cache-Control')?.value, 'no-cache, no-store, must-revalidate');
}

console.log('Deployment hardening checks passed for both Vercel project roots.');
