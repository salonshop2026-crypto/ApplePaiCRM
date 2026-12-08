import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('../src/services/salonV2ApiService.ts', import.meta.url), 'utf8');

for (const operation of [
  'loadSalonV2PublicHomepage',
  'resolveSalonV2PublicBranchId',
  'loadSalonV2PublicServices',
  'loadSalonV2PublicStyles',
  'loadSalonV2PublicStoreProducts',
  'createSalonV2Appointment',
  'createSalonV2StoreOrder',
  'applySalonV2InventoryAdjustment',
  'recordSalonV2StaffPunch',
]) assert.match(source, new RegExp(`export async function ${operation}\\(`));

for (const rpc of [
  'create_public_appointment',
  'create_public_store_order',
  'apply_inventory_adjustment',
  'record_staff_punch',
]) assert.ok(source.includes(`salonV2.rpc('${rpc}'`), `Missing ${rpc} gateway`);

assert.match(source, /service_variants\(\*,branch_service_prices\(\*\)\)/);
assert.match(source, /store_product_images\(\*\),inventory_items\(branch_inventory_balances\(\*\)\)/);
assert.match(source, /filter\(\(balance: \{ branch_id\?: string \}\) => balance\.branch_id === resolvedBranchId\)/);

console.log('salon_v2 API service checks passed: public reads and atomic writes are connected through one gateway.');
