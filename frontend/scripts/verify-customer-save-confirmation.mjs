import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/contexts/CustomersContext.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup(saveResult) {
  let context;
  let rows = [];
  let writes = 0;
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: null, error: null }),
  };
  const supabase = {
    from: table => {
      assert.equal(table, 'customers');
      return {
        ...query,
        insert: payload => {
          writes++;
          assert.equal(payload.shop_id, 1);
          return { select: () => ({ single: async () => saveResult }) };
        },
      };
    },
  };
  const React = {
    createContext: () => ({ Provider: 'provider' }),
    useContext: () => context,
    useState: initial => {
      const value = typeof initial === 'function' ? initial() : initial;
      if (Array.isArray(value)) return [rows, next => { rows = typeof next === 'function' ? next(rows) : next; }];
      return [value, () => {}];
    },
    useEffect: () => {},
    useCallback: fn => fn,
    useRef: value => ({ current: value }),
  };
  const mocks = {
    react: React,
    'react/jsx-runtime': { jsx: (_, props) => { context = props.value; return null; } },
    '@/services/browserCache': { writeBrowserCache: () => {} },
    '@/services/paginatedRead': { readAllRows: async () => ({ data: [], error: null }) },
    '@/lib/supabase': { isSupabaseConfigured: true, supabase },
    '@/services/salonDataService': {
      createId: () => '11111111-1111-4111-8111-111111111111',
      getActiveShopId: () => 1, getActiveShopIdSync: () => 1,
      isManagerShopLocked: () => false, subscribeToActiveShop: () => () => {},
      reportPersistenceError: () => {},
    },
    '@/services/cloudinaryUrl': { requireSalonCloudinaryUrl: () => {} },
  };
  const exports = {};
  new Function('exports', 'require', code)(exports, name => {
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  });
  exports.CustomersProvider({ children: null });
  return { context, getRows: () => rows, getWrites: () => writes };
}

const customer = { name: 'Saved Client', phone: '9876543210', email: '', gender: 'female', preferredServices: [], photo: '' };
const failed = setup({ data: null, error: new Error('Database rejected customer') });
await assert.rejects(() => failed.context.addCustomer(customer), /Database rejected customer/);
assert.equal(failed.getWrites(), 1);
assert.deepEqual(failed.getRows(), [], 'A failed save must not appear in the customer list');

const confirmed = setup({ data: { id: '11111111-1111-4111-8111-111111111111' }, error: null });
const saved = await confirmed.context.addCustomer(customer);
assert.equal(saved.id, confirmed.getRows()[0].id);
assert.equal(confirmed.getRows().length, 1);
console.log('Customer save confirmation checks passed.');
