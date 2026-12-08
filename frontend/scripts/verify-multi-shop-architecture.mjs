import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const expect = (name, condition) => checks.push({ name, condition: Boolean(condition) });

const catalogMigration = read('supabase/migrations/20261023_public_catalog_shop_and_service_pricing.sql');
const syncMigration = read('supabase/migrations/20261026_customer_registration_sync.sql');
const scopeMigration = read('supabase/migrations/20261027_multi_shop_authorization.sql');
const orderMigration = read('supabase/migrations/20261028_transactional_public_order.sql');
const services = read('frontend/src/contexts/ServicesContext.tsx');
const store = read('frontend/src/contexts/StoreContext.tsx');
const styles = read('frontend/src/contexts/StylesContext.tsx');
const salonData = read('frontend/src/services/salonDataService.ts');
const tally = read('frontend/src/contexts/TallyContext.tsx');
const customers = read('frontend/src/contexts/CustomersContext.tsx');

expect('Main Branch stored explicitly', catalogMigration.includes('public_catalog_shop_id'));
expect('Two Admins supported', catalogMigration.includes('matching_admins < 1'));
expect('Customer sync does not fall back to Shop 1', !syncMigration.includes('target_shop_id := 1'));
expect('Customer trigger only handles customer accounts', syncMigration.includes("meta_account_type <> 'customer'"));
expect('Services resolve public shop', services.includes("rpc('resolve_public_catalog_shop_id')"));
expect('Public store resolves public shop', store.includes('resolvePublicCatalogShopId()'));
expect('Store mutations are shop-qualified', store.includes(".eq('shop_id', scopedShopId)"));
expect('Saved styles use resolved shop', styles.includes('p_shop_id: publicShopId'));
expect('RLS derives child scope from parent', scopeMigration.includes('i.id = inventory_in_use.item_id'));
expect('Legacy direct public writes are removed', scopeMigration.includes('drop policy if exists public_create_orders'));
expect('Legacy permissive policies are explicitly removed', scopeMigration.includes('drop policy if exists profiles_self_update_policy'));
expect('Staff writes are linked to authenticated staff identity', scopeMigration.includes('public.current_staff_member_id()'));
expect('Public order RPC resolves Main Branch server-side', orderMigration.includes('target_shop_id := public.resolve_public_catalog_shop_id()'));
expect('Public order total uses database prices', orderMigration.includes('sum(p.price * r.quantity)'));
expect('Public order inventory change is atomic', orderMigration.includes("raise exception 'Inventory changed while the order was being placed'"));
expect('Public frontend uses transactional order RPC', store.includes("rpc('create_public_store_order'"));
expect('Repeated auth refresh does not emit a duplicate branch change', salonData.includes('if (activeShopIdState === nextShopId) return false;'));
expect('Tally data is not cleared for the already-active branch', tally.includes('if (currentShop === shop) return currentShop;'));
expect('Customer data is not cleared for the already-active branch', customers.includes('if (currentShop === newId) return currentShop;'));

const failed = checks.filter((check) => !check.condition);
for (const check of checks) console.log(`${check.condition ? 'PASS' : 'FAIL'} ${check.name}`);
if (failed.length) process.exit(1);
console.log(`Multi-shop architecture checks passed: ${checks.length}/${checks.length}`);
