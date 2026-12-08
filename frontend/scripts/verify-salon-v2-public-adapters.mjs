import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('../src/services/salonV2PublicAdapters.ts', import.meta.url), 'utf8');

for (const mapper of [
  'mapSalonV2HeroBanner',
  'mapSalonV2PromotionalBanner',
  'mapSalonV2SalonSpace',
  'mapSalonV2Director',
  'mapSalonV2Style',
  'mapSalonV2Service',
  'mapSalonV2StoreProduct',
]) assert.match(source, new RegExp(`export function ${mapper}\\(`));

for (const targetColumn of [
  'desktop_image_url', 'badge_text', 'call_to_action_url', 'cover_image_url',
  'statistics_json', 'media_type_code', 'service_variants', 'branch_service_prices',
  'selling_price_amount', 'store_product_images', 'branch_inventory_balances',
]) assert.ok(source.includes(targetColumn), `Adapter must map ${targetColumn}`);

assert.match(source, /mode === 'single_image' \? 'single' : mode/);
assert.match(source, /priceTypeCode === 'starting_from'/);
assert.match(source, /text\(price\.branch_id\) === branchId/);
assert.match(source, /statusCode === 'active' \|\| statusCode === 'out_of_stock'/);

console.log('salon_v2 public adapter checks passed: homepage, service, style and store mappings are present.');
