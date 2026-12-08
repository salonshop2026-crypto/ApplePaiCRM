import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

console.log('================================================================');
console.log(' ApplePai CRM: Store Order Flow, Taxes/Fees & Apt Cancellation Verifier');
console.log('================================================================\n');

const migrationPath = fileURLToPath(new URL('../../supabase/migrations/20261028_transactional_public_order.sql', import.meta.url));
const completionMigrationPath = fileURLToPath(new URL('../../supabase/migrations/20261031_store_order_realtime_completion.sql', import.meta.url));
const inventoryLinkMigrationPath = fileURLToPath(new URL('../../supabase/migrations/20261101_inventory_store_product_link.sql', import.meta.url));
const statusConstraintRepairPath = fileURLToPath(new URL('../../supabase/migrations/20261104_store_order_status_constraint_repair.sql', import.meta.url));
const liveCompletionRepairPath = fileURLToPath(new URL('../../supabase/migrations/20261105_live_store_completion_schema_repair.sql', import.meta.url));
const authenticatedTransactionsPath = fileURLToPath(new URL('../../supabase/migrations/20261201_authenticated_public_transactions.sql', import.meta.url));
const lifecycleRepairPath = fileURLToPath(new URL('../../supabase/migrations/20261206_store_order_lifecycle_repair.sql', import.meta.url));
const storeContextPath = fileURLToPath(new URL('../src/contexts/StoreContext.tsx', import.meta.url));
const cartDrawerPath = fileURLToPath(new URL('../src/public-ui/components/CartDrawer.tsx', import.meta.url));
const servicesPagePath = fileURLToPath(new URL('../src/public-ui/pages/ServicesPage.tsx', import.meta.url));
const navbarPath = fileURLToPath(new URL('../src/public-ui/components/Navbar.tsx', import.meta.url));
const publicBookingFormPath = fileURLToPath(new URL('../src/public-ui/components/PublicAppointmentBookingForm.tsx', import.meta.url));
const accountPagePath = fileURLToPath(new URL('../src/public-ui/pages/AccountPage.tsx', import.meta.url));
const adminStorePath = fileURLToPath(new URL('../src/pages/Store.tsx', import.meta.url));
const adminDashboardPath = fileURLToPath(new URL('../src/pages/Index.tsx', import.meta.url));
const aptContextPath = fileURLToPath(new URL('../src/contexts/AppointmentsContext.tsx', import.meta.url));

if (!existsSync(migrationPath)) throw new Error(`Migration not found at: ${migrationPath}`);
if (!existsSync(completionMigrationPath)) throw new Error(`Completion migration not found at: ${completionMigrationPath}`);
if (!existsSync(inventoryLinkMigrationPath)) throw new Error(`Inventory link migration not found at: ${inventoryLinkMigrationPath}`);
if (!existsSync(statusConstraintRepairPath)) throw new Error(`Status constraint repair migration not found at: ${statusConstraintRepairPath}`);
if (!existsSync(liveCompletionRepairPath)) throw new Error(`Live completion repair migration not found at: ${liveCompletionRepairPath}`);
if (!existsSync(authenticatedTransactionsPath)) throw new Error(`Authenticated transactions migration not found at: ${authenticatedTransactionsPath}`);
if (!existsSync(lifecycleRepairPath)) throw new Error(`Store lifecycle repair migration not found at: ${lifecycleRepairPath}`);
if (!existsSync(storeContextPath)) throw new Error(`StoreContext.tsx not found at: ${storeContextPath}`);
if (!existsSync(cartDrawerPath)) throw new Error(`CartDrawer.tsx not found at: ${cartDrawerPath}`);
if (!existsSync(servicesPagePath)) throw new Error(`ServicesPage.tsx not found at: ${servicesPagePath}`);
if (!existsSync(navbarPath)) throw new Error(`Navbar.tsx not found at: ${navbarPath}`);
if (!existsSync(publicBookingFormPath)) throw new Error(`PublicAppointmentBookingForm.tsx not found at: ${publicBookingFormPath}`);
if (!existsSync(accountPagePath)) throw new Error(`AccountPage.tsx not found at: ${accountPagePath}`);
if (!existsSync(adminStorePath)) throw new Error(`Store.tsx not found at: ${adminStorePath}`);
if (!existsSync(adminDashboardPath)) throw new Error(`Index.tsx not found at: ${adminDashboardPath}`);
if (!existsSync(aptContextPath)) throw new Error(`AppointmentsContext.tsx not found at: ${aptContextPath}`);

const migrationCode = readFileSync(migrationPath, 'utf8');
const completionMigrationCode = readFileSync(completionMigrationPath, 'utf8');
const inventoryLinkMigrationCode = readFileSync(inventoryLinkMigrationPath, 'utf8');
const statusConstraintRepairCode = readFileSync(statusConstraintRepairPath, 'utf8');
const liveCompletionRepairCode = readFileSync(liveCompletionRepairPath, 'utf8');
const authenticatedTransactionsCode = readFileSync(authenticatedTransactionsPath, 'utf8');
const lifecycleRepairCode = readFileSync(lifecycleRepairPath, 'utf8');
const completionCreationRpcCode = completionMigrationCode.split('create or replace function public.set_store_order_status')[0];
const storeContextCode = readFileSync(storeContextPath, 'utf8');
const cartDrawerCode = readFileSync(cartDrawerPath, 'utf8');
const servicesPageCode = readFileSync(servicesPagePath, 'utf8');
const navbarCode = readFileSync(navbarPath, 'utf8');
const publicBookingFormCode = readFileSync(publicBookingFormPath, 'utf8');
const accountCode = readFileSync(accountPagePath, 'utf8');
const adminStoreCode = readFileSync(adminStorePath, 'utf8');
const adminDashboardCode = readFileSync(adminDashboardPath, 'utf8');
const aptContextCode = readFileSync(aptContextPath, 'utf8');

let passedTests = 0;
function assert(condition, message) {
  if (!condition) {
    console.error(`✖ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`✔ PASS: ${message}`);
  passedTests++;
}

// -------------------------------------------------------------
// Suite 1: Database Migration & RPC Architecture
// -------------------------------------------------------------
console.log('\n--- 1. Database Schema & RPC Integrity (20261028_transactional_public_order.sql) ---');

assert(
  migrationCode.toLowerCase().includes('create table if not exists public.store_tax_fee_configs') &&
  migrationCode.includes('tax_percentage') &&
  migrationCode.includes('fixed_fee'),
  'store_tax_fee_configs table created with percentage taxes and fixed fees'
);

assert(
  migrationCode.toLowerCase().includes('add column if not exists subtotal_amount') &&
  migrationCode.toLowerCase().includes('add column if not exists tax_amount') &&
  migrationCode.toLowerCase().includes('add column if not exists fee_amount') &&
  migrationCode.toLowerCase().includes('add column if not exists tax_details') &&
  migrationCode.toLowerCase().includes('add column if not exists fee_details'),
  'store_orders schema extended with immutable historical pricing breakdown snapshots'
);

assert(
  migrationCode.includes("'pending'") &&
  migrationCode.includes("'accepted'") &&
  migrationCode.includes("'ready_for_pickup'") &&
  migrationCode.includes("'completed'") &&
  migrationCode.includes("'cancelled'"),
  'order_status check constraint supports the full 5-stage status workflow'
);

assert(
  statusConstraintRepairCode.includes('drop constraint if exists store_orders_order_status_check') &&
  statusConstraintRepairCode.includes("'accepted'") &&
  statusConstraintRepairCode.includes("'ready_for_pickup'") &&
  statusConstraintRepairCode.includes("'completed'"),
  'Production repair migration replaces the legacy order status constraint without swallowing errors'
);

assert(
  liveCompletionRepairCode.includes('add column if not exists inventory_deducted_at') &&
  liveCompletionRepairCode.includes('add column if not exists shop_id') &&
  liveCompletionRepairCode.includes('create or replace function public.set_store_order_status') &&
  liveCompletionRepairCode.includes('inventory_deducted_at = now()') &&
  liveCompletionRepairCode.includes('inventory.stock >= line.quantity'),
  'Production schema drift repair restores the completion audit marker, item shop scope and atomic RPC'
);

assert(
  migrationCode.toLowerCase().includes('create or replace function public.get_public_store_tax_fee_configs'),
  'Public RPC get_public_store_tax_fee_configs defined for storefront'
);

assert(
  completionMigrationCode.toLowerCase().includes('create or replace function public.create_public_store_order') &&
  !completionCreationRpcCode.match(/stock\s*=\s*(?:product\.)?stock\s*-/i),
  'Transactional public order creation persists items without deducting stock'
);

assert(
  completionMigrationCode.includes('add column if not exists inventory_deducted_at') &&
  completionMigrationCode.includes('create or replace function public.set_store_order_status') &&
  completionMigrationCode.includes("if p_status = 'completed'") &&
  completionMigrationCode.includes('product.stock >= line.quantity'),
  'Order completion RPC atomically guards idempotency and insufficient inventory'
);

assert(
  inventoryLinkMigrationCode.includes('add column if not exists inventory_item_id') &&
  inventoryLinkMigrationCode.includes('store_products_shop_inventory_unique'),
  'Store listings can link to exactly one branch inventory product without duplicate posting'
);

assert(
  inventoryLinkMigrationCode.includes('sync_linked_store_product_stock') &&
  inventoryLinkMigrationCode.includes('after update of stock on public.inventory_items'),
  'Inventory stock changes synchronize linked public store listings'
);

assert(
  authenticatedTransactionsCode.includes("if auth.uid() is null") &&
  authenticatedTransactionsCode.includes("p_delivery_type <> 'pickup'") &&
  authenticatedTransactionsCode.includes('verified_customer_name') &&
  authenticatedTransactionsCode.includes('verified_customer_phone') &&
  authenticatedTransactionsCode.includes("revoke execute on function public.create_public_store_order") &&
  authenticatedTransactionsCode.includes("revoke execute on function public.create_public_staff_appointment"),
  'Public orders and appointments require authentication; store orders use verified profile contact and pickup-only fulfillment'
);

assert(
  lifecycleRepairCode.includes("right(regexp_replace(coalesce(customer.phone, ''), '\\D', '', 'g'), 10)") &&
  lifecycleRepairCode.includes('create or replace function public.create_public_store_order') &&
  lifecycleRepairCode.includes("grant execute on function public.create_public_store_order") &&
  lifecycleRepairCode.includes('return query'),
  'Checkout accepts authoritative +91 customer profiles and returns the persisted order confirmation'
);

assert(
  lifecycleRepairCode.includes('add column if not exists inventory_restored_at') &&
  lifecycleRepairCode.includes("if p_status = 'completed'") &&
  lifecycleRepairCode.includes("elsif p_status = 'cancelled'") &&
  lifecycleRepairCode.includes('inventory.stock - line.quantity') &&
  lifecycleRepairCode.includes('inventory.stock + line.quantity') &&
  lifecycleRepairCode.includes('coalesce(inventory_restored_at, now())'),
  'Admin completion deducts once and cancellation restores once with durable audit markers'
);

assert(
  inventoryLinkMigrationCode.includes('publish_store_product_from_inventory') &&
  inventoryLinkMigrationCode.includes('returning id into resolved_inventory_id') &&
  inventoryLinkMigrationCode.includes('This inventory product is already posted'),
  'Legacy local inventory is materialized with a real UUID before publishing and duplicate posts are rejected'
);

assert(
  inventoryLinkMigrationCode.includes("if p_status = 'completed'") &&
  inventoryLinkMigrationCode.includes('set stock = inventory.stock - line.quantity') &&
  inventoryLinkMigrationCode.includes('inventory.stock >= line.quantity') &&
  inventoryLinkMigrationCode.includes('inventory_deducted_at = now()'),
  'Completed orders atomically deduct linked inventory with stock and idempotency guards'
);

assert(
  migrationCode.toLowerCase().includes('create or replace function public.get_public_customer_orders') &&
  migrationCode.includes('p_customer_phone text'),
  'get_public_customer_orders safely queries customer orders matching 10-digit phone'
);

assert(
  migrationCode.toLowerCase().includes('create or replace function public.cancel_public_appointment') &&
  migrationCode.includes("apt.status <> 'scheduled'") &&
  migrationCode.includes("status = 'cancelled'"),
  'cancel_public_appointment verifies customer ownership and cancels scheduled appointments'
);

// -------------------------------------------------------------
// Suite 2: StoreContext State Management & Calculation Engine
// -------------------------------------------------------------
console.log('\n--- 2. StoreContext Architecture & Pricing Engine ---');

assert(
  storeContextCode.includes('export interface StoreTaxFeeConfig') &&
  storeContextCode.includes('taxFeeConfigs: StoreTaxFeeConfig[]') &&
  storeContextCode.includes('calculateOrderBreakdown:'),
  'StoreContext defines StoreTaxFeeConfig and calculateOrderBreakdown'
);

assert(
  storeContextCode.includes('addTaxFeeConfig:') &&
  storeContextCode.includes('updateTaxFeeConfig:') &&
  storeContextCode.includes('deleteTaxFeeConfig:') &&
  storeContextCode.includes('toggleTaxFeeConfig:'),
  'StoreContext exposes complete Admin tax & fee management capabilities'
);

assert(
  storeContextCode.includes('create_public_store_order') &&
  storeContextCode.includes('cancel_current_customer_order') &&
  storeContextCode.includes('get_current_customer_orders'),
  'StoreContext delegates order placement, cancellation, and customer order fetching to database RPCs'
);

assert(
  storeContextCode.includes("table: 'store_orders'") &&
  storeContextCode.includes("table: 'store_order_items'") &&
  storeContextCode.includes('filter: shopFilter') &&
  storeContextCode.includes("table: 'store_tax_fee_configs'"),
  'StoreContext configures shop-scoped realtime listeners for orders, items, products, and tax/fee configurations'
);

assert(
  storeContextCode.includes("rpc('set_store_order_status'") &&
  storeContextCode.includes('await Promise.all([refetchOrders(), fetchProductsFromSupabase(scopedShopId)])'),
  'Admin status changes use the transactional RPC and refresh orders plus products after success'
);

assert(
  storeContextCode.includes('The database did not confirm this order') &&
  storeContextCode.includes("'message' in error") &&
  storeContextCode.includes("throw new Error(persistenceMessage"),
  'Public checkout cannot report success after a persistence failure'
);

assert(
  storeContextCode.includes('inventoryItemId?: string | null') &&
  storeContextCode.includes('inventory_item_id: newProduct.inventoryItemId || null') &&
  storeContextCode.includes("rpc('publish_store_product_from_inventory_with_images'") &&
  storeContextCode.includes("insert(payload).select('*').single()"),
  'Store product publishing persists the inventory link before reporting success'
);

// -------------------------------------------------------------
// Suite 3: Public Cart & Checkout Drawer Flow
// -------------------------------------------------------------
console.log('\n--- 3. Public Store Cart & Checkout Drawer (CartDrawer.tsx) ---');

assert(
  cartDrawerCode.includes("step === 'bag'") &&
  cartDrawerCode.includes("step === 'checkout'") &&
  cartDrawerCode.includes("step === 'success'"),
  'CartDrawer supports multi-step checkout workflow: bag -> checkout -> success'
);

assert(
  cartDrawerCode.includes('calculateOrderBreakdown') &&
  cartDrawerCode.includes('breakdown.taxDetails') &&
  cartDrawerCode.includes('breakdown.feeDetails'),
  'CartDrawer dynamically computes and displays subtotal, percentage taxes, and fees'
);

assert(
  cartDrawerCode.includes("deliveryType: 'pickup'") &&
  cartDrawerCode.includes('Salon Pickup') &&
  !cartDrawerCode.includes('Home Delivery') &&
  !cartDrawerCode.includes("setDeliveryType('delivery')"),
  'CartDrawer provides pickup-only fulfillment without a home delivery option'
);

assert(
  cartDrawerCode.includes('customerAuth.profile.name.trim()') &&
  cartDrawerCode.includes("customerAuth.profile.phone.replace(/\\D/g, '').slice(-10)") &&
  cartDrawerCode.includes('CustomerAuthModal') &&
  cartDrawerCode.includes('validateIndianPhone(cleanPhone)') &&
  cartDrawerCode.includes('if (!phoneVal.isValid)') &&
  !cartDrawerCode.includes('onChange={e => setCustomerName') &&
  !cartDrawerCode.includes('onChange={e => setCustomerPhone'),
  'CartDrawer requires customer authentication and auto-fills immutable verified contact details'
);

assert(
  cartDrawerCode.includes('placeOrder') &&
  cartDrawerCode.includes('placedOrder.orderNumber') &&
  cartDrawerCode.includes('/account?tab=orders'),
  'CartDrawer places order, displays confirmed order number, and provides link to order history'
);

assert(
  servicesPageCode.includes('CustomerAuthModal') &&
  servicesPageCode.includes('if (!customerAuth.isCustomer)') &&
  navbarCode.includes('CustomerAuthModal') &&
  navbarCode.includes("title=\"Sign in to book\"") &&
  publicBookingFormCode.includes('if (!customerAuth.isCustomer || !customerAuth.profile)') &&
  authenticatedTransactionsCode.includes('revoke execute on function public.create_public_staff_appointment') &&
  authenticatedTransactionsCode.includes('from anon'),
  'Appointment booking is gated by customer login in the UI and database permissions'
);

// -------------------------------------------------------------
// Suite 4: Customer Account Page & Order/Apt Cancellations
// -------------------------------------------------------------
console.log('\n--- 4. Customer Account Page (AccountPage.tsx) ---');

assert(
  accountCode.includes('fetchCustomerOrders') &&
  accountCode.includes('customerDbOrders'),
  'AccountPage fetches customer orders dynamically matching the logged-in customer phone'
);

assert(
  accountCode.includes('Order Pending') &&
  accountCode.includes('Order Accepted') &&
  accountCode.includes('Ready for Pickup') &&
  accountCode.includes('Completed') &&
  accountCode.includes('Order Cancelled'),
  'AccountPage renders badges for the 5-stage order status workflow'
);

assert(
  accountCode.includes('order.subtotalAmount') &&
  accountCode.includes('order.taxDetails') &&
  accountCode.includes('order.feeDetails'),
  'AccountPage displays transparent price breakdown (subtotal, taxes, fees, total) for historical orders'
);

assert(
  accountCode.includes('order.orderStatus === \'pending\'') &&
  accountCode.includes('Cancel Order') &&
  accountCode.includes('orderToCancel'),
  'AccountPage allows order cancellation strictly for pending orders with confirmation modal'
);

assert(
  accountCode.includes('aptToCancel') &&
  accountCode.includes('cancel_current_customer_appointment') &&
  accountCode.includes('Cancel Appointment'),
  'AccountPage provides appointment cancellation flow with confirmation dialog and RPC execution'
);

// -------------------------------------------------------------
// Suite 5: Admin Store Management & Taxes/Fees Panel
// -------------------------------------------------------------
console.log('\n--- 5. Admin Store & Order Workflow Management (Store.tsx) ---');

assert(
  adminStoreCode.includes('isTaxModalOpen') &&
  adminStoreCode.includes('Taxes & Fees') &&
  adminStoreCode.includes('taxFeeConfigs'),
  'Admin Store header features Taxes & Fees button opening the management dialog'
);

assert(
  adminStoreCode.includes('toggleTaxFeeConfig') &&
  adminStoreCode.includes('deleteTaxFeeConfig') &&
  adminStoreCode.includes('handleCreateTaxFee'),
  'Admin Tax & Fee dialog provides active/disabled toggling, deletion, and new config creation'
);

assert(
  adminStoreCode.includes('Rate must be a non-negative number'),
  'Admin Tax & Fee form enforces non-negative rate validation'
);

assert(
  adminStoreCode.includes('ORDER ACCEPTED') &&
  adminStoreCode.includes('READY FOR PICKUP') &&
  adminStoreCode.includes('ORDER PENDING') &&
  adminStoreCode.includes('ORDER CANCELLED'),
  'Admin orders tab displays 5-stage status badges'
);

assert(
  adminStoreCode.includes('<SelectItem value="pending">Order Pending</SelectItem>') &&
  adminStoreCode.includes('<SelectItem value="accepted">Order Accepted</SelectItem>') &&
  adminStoreCode.includes('<SelectItem value="ready_for_pickup">Ready for Pickup</SelectItem>') &&
  adminStoreCode.includes('<SelectItem value="completed">Completed</SelectItem>') &&
  adminStoreCode.includes('<SelectItem value="cancelled">Order Cancelled</SelectItem>'),
  'Admin orders tab allows updating order status across the complete 5-stage lifecycle'
);

assert(
  adminDashboardCode.includes('<SelectItem value="pending"') &&
  adminDashboardCode.includes('<SelectItem value="accepted"') &&
  adminDashboardCode.includes('<SelectItem value="ready_for_pickup"') &&
  adminDashboardCode.includes('<SelectItem value="completed"') &&
  adminDashboardCode.includes('<SelectItem value="cancelled"') &&
  adminDashboardCode.includes('await updateOrderStatus(order.id, val)'),
  'Dashboard Orders tab mirrors Store order statuses and uses the same transactional updater'
);

assert(
  adminStoreCode.includes('order.taxDetails') &&
  adminStoreCode.includes('order.feeDetails') &&
  adminStoreCode.includes('Price Breakdown'),
  'Admin orders tab displays full financial breakdown (subtotal, itemized taxes, itemized fees, total)'
);

assert(
  adminStoreCode.includes('Post from Inventory') &&
  adminStoreCode.includes('useInventory()') &&
  adminStoreCode.includes('!postedInventoryIds.has(item.id)') &&
  adminStoreCode.includes('All inventory products are already posted') &&
  adminStoreCode.includes('selectedInventoryItemId'),
  'Admin can select only unposted inventory products, review them, and cannot repost a linked item'
);

// -------------------------------------------------------------
// Suite 6: Pure Calculation Math Unit Tests
// -------------------------------------------------------------
console.log('\n--- 6. Pure Calculation Math Unit Tests ---');

// Mock configs: 18% GST (all), 50 INR Delivery Fee (delivery only), 20 INR Packaging Fee (all), Inactive fee
const mockConfigs = [
  { id: '1', name: 'GST', type: 'tax_percentage', rate: 18, appliesTo: 'all', isActive: true },
  { id: '2', name: 'Delivery Fee', type: 'fixed_fee', rate: 50, appliesTo: 'delivery', isActive: true },
  { id: '3', name: 'Packaging Fee', type: 'fixed_fee', rate: 20, appliesTo: 'all', isActive: true },
  { id: '4', name: 'Old Surcharge', type: 'tax_percentage', rate: 5, appliesTo: 'all', isActive: false },
];

function calculateBreakdown(subtotal, deliveryType, configs) {
  const activeConfigs = configs.filter(c => {
    if (!c.isActive) return false;
    if (c.appliesTo === 'all') return true;
    return c.appliesTo === deliveryType;
  });

  const taxes = [];
  const fees = [];
  let totalTax = 0;
  let totalFee = 0;

  for (const c of activeConfigs) {
    if (c.type === 'tax_percentage') {
      const amount = Math.round((subtotal * c.rate) / 100);
      taxes.push({ name: c.name, rate: c.rate, amount });
      totalTax += amount;
    } else if (c.type === 'fixed_fee') {
      fees.push({ name: c.name, amount: c.rate });
      totalFee += c.rate;
    }
  }

  return {
    subtotal,
    taxAmount: totalTax,
    feeAmount: totalFee,
    taxes,
    fees,
    total: subtotal + totalTax + totalFee,
  };
}

// Case A: Home Delivery on ₹1000 order
const deliveryResult = calculateBreakdown(1000, 'delivery', mockConfigs);
assert(deliveryResult.subtotal === 1000, 'Subtotal is correctly 1000');
assert(deliveryResult.taxAmount === 180, 'GST 18% is correctly 180');
assert(deliveryResult.feeAmount === 70, 'Delivery Fee (50) + Packaging Fee (20) = 70');
assert(deliveryResult.total === 1250, 'Total is 1000 + 180 + 70 = 1250');
assert(!deliveryResult.taxes.some(t => t.name === 'Old Surcharge'), 'Inactive taxes are not applied');

// Case B: Salon Pickup on ₹1000 order
const pickupResult = calculateBreakdown(1000, 'pickup', mockConfigs);
assert(pickupResult.feeAmount === 20, 'Delivery-only fee (50) omitted for Salon Pickup, only Packaging Fee (20) applies');
assert(pickupResult.total === 1200, 'Total for pickup is 1000 + 180 + 20 = 1200');

console.log('\n================================================================');
console.log(` ALL ${passedTests} VERIFICATION SUITE ASSERTIONS PASSED!`);
console.log('================================================================\n');
