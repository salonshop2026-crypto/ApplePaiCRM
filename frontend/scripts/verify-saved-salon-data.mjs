import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const read = name => fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const source = read('services/shopService.ts');
let queryError = null;
let rows = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, shop_name: `Saved branch ${i + 1}`, is_available: true }));
const cached = new Map();
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports, console, crypto: globalThis.crypto,
  localStorage: { getItem: key => cached.get(key), setItem: (key, value) => cached.set(key, value) },
  require: name => name === '@/lib/supabase' ? {
    isSupabaseConfigured: true,
    supabase: { rpc: async name => { assert.equal(name,'get_shop_staff_counts'); return {data:[{shop_id:1,staff_count:1}],error:null}; }, from: table => {
      if (table === 'staff_members') return { select: async () => ({ data: [{ shop_id: 1 }], error: null }) };
      if (table === 'profiles') {
        const profileQuery = { eq: () => profileQuery, order: async () => ({data:[],error:null}), in: async () => ({data:[],error:null}) };
        return { select: () => profileQuery };
      }
      assert.equal(table, 'shops');
      // No insert/upsert method: branch reads must never write sample branches.
      return { select: () => ({ order: async () => ({ data: rows, error: queryError }) }) };
    } },
  } : {},
});
const service = exports.shopService;
assert.equal((await service.getShopsList()).length, 6);
assert.equal((await service.getShopsList())[0].staffCount, 1);
assert.equal((await service.seedPredefinedShops())[0].name, 'Saved branch 1');
rows = [];
assert.equal((await service.getShopsList()).length, 0, 'Empty database must not become seven demo branches');
queryError = new Error('Connection unavailable');
await assert.rejects(() => service.getShopsList(), /Connection unavailable/);
for (const [file, state] of [
  ['StaffContext', 'employees'], ['CustomersContext', 'customers'], ['AppointmentsContext', 'appointments'],
  ['TallyContext', 'tallyItems'], ['StoreContext', 'orders'], ['AttendanceContext', 'records'],
]) {
  const ast = ts.createSourceFile(file, read(`contexts/${file}.tsx`), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let checked = false;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isArrayBindingPattern(node.name) && node.name.elements[0]?.name?.getText(ast) === state) {
      const initial = node.initializer.arguments[0];
      const empty = value => ts.isArrayLiteralExpression(value) && value.elements.length === 0;
      assert.ok(empty(initial) || (ts.isArrowFunction(initial) && empty(initial.body)), `${file} must start with an empty saved-record list`);
      checked = true;
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(checked, `${file} starts empty until saved records load`);
}
assert.ok(!read('components/Layout.tsx').includes('fallbackBranches'));
assert.ok(!source.includes('PREDEFINED_7_SHOPS'));
assert.ok(read('config/runtime.ts').includes('demoModeEnabled = false'));
assert.ok(!read('contexts/AuthContext-Loginpage.tsx').includes('demoModeEnabled || isKnownDemoAccount'));
console.log('Saved salon data checks passed: real branch reads, no seed writes, empty/error handling, no initial demo records, no demo auth.');
