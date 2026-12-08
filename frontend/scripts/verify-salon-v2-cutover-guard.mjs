import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const guard = await fs.readFile(new URL('../src/lib/salonV2.ts', import.meta.url), 'utf8');
const shadow = await fs.readFile(new URL('../src/services/salonV2ShadowReadService.ts', import.meta.url), 'utf8');
const main = await fs.readFile(new URL('../src/main.tsx', import.meta.url), 'utf8');
const env = await fs.readFile(new URL('../.env.vercel.example', import.meta.url), 'utf8');

assert.match(guard, /isSalonV2ApplicationAdapterReady = false/);
assert.match(guard, /isSalonV2CutoverRequested && !isSalonV2ApiExposed/);
assert.match(guard, /isSalonV2CutoverRequested && !isSalonV2ApplicationAdapterReady/);
assert.match(shadow, /if \(!areSalonV2ShadowReadsEnabled\) return null/);
assert.match(shadow, /legacyCount === targetCount/);
assert.match(main, /runSalonV2ShadowReadAudit\(\)/);
assert.match(main, /legacy data remains active/);
for (const variable of [
  'VITE_SALON_V2_API_EXPOSED=true',
  'VITE_SALON_V2_SHADOW_READS_ENABLED=true',
  'VITE_SALON_V2_CUTOVER_ENABLED=false',
]) assert.ok(env.includes(variable), `${variable} must match the verified shadow-release phase`);

console.log('salon_v2 cutover guard checks passed: API, shadow reads and cutover are fail-closed.');
