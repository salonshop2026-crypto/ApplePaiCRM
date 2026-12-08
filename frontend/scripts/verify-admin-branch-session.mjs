import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/services/salonDataService.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadService(cachedUser, selectedShop) {
  const values = new Map([['saloniq_active_shop_id', String(selectedShop)]]);
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    console,
    window: { location: { pathname: '/admin/customers' } },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    require: name => name === '@/lib/portalAuthStorage'
      ? { getPortalCachedUser: () => JSON.stringify(cachedUser) }
      : { isSupabaseConfigured: false, supabase: null },
  });
  return exports;
}

const service = loadService({ role: 'ADMIN', shopId: 1 }, 2);
assert.equal(service.getActiveShopIdSync(), 2, 'Reload restores the selected admin branch');
service.setTrustedUserShop({ role: 'ADMIN', shopId: 1 });
assert.equal(service.getActiveShopIdSync(), 2, 'Auth refresh keeps the selected admin branch');
assert.equal(service.setActiveShopId(3, true), true, 'Admin can select another branch');
service.setTrustedUserShop({ role: 'ADMIN', shopId: 1 });
assert.equal(service.getActiveShopIdSync(), 3, 'Repeated auth refresh does not move the admin');
service.setActiveShopId(1, true);
assert.equal(service.getActiveShopIdSync(), 1, 'New admin login can restore the assigned branch');
service.setTrustedUserShop({ role: 'MANAGER', shopId: 4 });
assert.equal(service.getActiveShopIdSync(), 4, 'Manager is locked to the assigned branch');
assert.equal(service.setActiveShopId(2), false, 'Manager cannot switch branches');
console.log('Admin branch session checks passed.');
