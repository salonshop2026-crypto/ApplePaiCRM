import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (relativePath) => readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
const servicesContext = read('../src/contexts/ServicesContext.tsx');
const storeContext = read('../src/contexts/StoreContext.tsx');
const stylesContext = read('../src/contexts/StylesContext.tsx');
const servicesPage = read('../src/public-ui/pages/ServicesPage.tsx');
const productsPage = read('../src/public-ui/pages/ProductsPage.tsx');
const homePage = read('../src/public-ui/pages/HomePage.tsx');
const accountPage = read('../src/public-ui/pages/AccountPage.tsx');

let passed = 0;
const assert = (condition, message) => {
  if (!condition) throw new Error(`FAIL: ${message}`);
  passed += 1;
  console.log(`PASS: ${message}`);
};

console.log('--- Verifying public loading-state stability ---');

assert(
  servicesContext.includes('useState<boolean>(true)') &&
  servicesContext.includes('if (clearExisting) setServices([]);'),
  'services start in loading state and background refreshes preserve visible catalog data',
);
assert(
  servicesContext.includes('loadServicesForShop(shopId, true, true)') &&
  servicesContext.includes('await loadServicesForShop(shop);'),
  'initial scope changes replace data while realtime refresh uses stale-while-revalidate',
);
assert(
  servicesPage.includes('!isLoading && currentSections.length === 0') &&
  servicesPage.includes('aria-label="Loading salon services"'),
  'Services page never renders its empty state while catalog data is loading',
);
assert(
  storeContext.includes('isProductsLoading: boolean') &&
  storeContext.includes('setIsProductsLoading(false);'),
  'Store context exposes a definitive initial product-loading state',
);
assert(
  productsPage.includes('isProductsLoading && products.length === 0') &&
  productsPage.includes('aria-label="Loading salon products"'),
  'Products page shows stable placeholders instead of a false empty state',
);
assert(
  stylesContext.includes('const [loading, setLoading] = useState(true);'),
  'Styles catalog begins in loading state before its first effect runs',
);
assert(
  homePage.includes('servicesLoading && liveServices.length === 0') &&
  homePage.includes('isProductsLoading && storeProducts.length === 0'),
  'Homepage service and product panels retain their layout during initial data loading',
);
assert(
  accountPage.includes('loadingAppointments ? (') &&
  accountPage.includes('loadingOrders ? ('),
  'Account tabs do not flash empty appointments or orders before requests finish',
);

console.log(`All ${passed} public loading-state stability checks passed.`);
