import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const dates = require('date-fns');
const source = fs.readFileSync(new URL('../src/components/DownloadDataTab.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const date = dates.format(new Date(), 'yyyy-MM-dd');
const matchingExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/utils/customerMatching.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:matchingExports});
const reportingExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/utils/reporting.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:reportingExports,require:()=>matchingExports});

function report({ branch = 1, monthly = false, yearly = false, transactions = [], orders = [], appointments = [], expenses = [], purchases = [], chosenDate = new Date() } = {}) {
  let result;
  let stateIndex = 0;
  const react = {
    useState: init => {const index=stateIndex++;const month=dates.format(chosenDate,'yyyy-MM');const scope=yearly?branch+':'+dates.format(chosenDate,'yyyy')+'-01-01:'+dates.format(chosenDate,'yyyy')+'-12-01':branch+':'+month+'-01:'+month+'-01';const value=index===0?(yearly?'yearly':monthly?'monthly':typeof init==='function'?init():init):index===1?chosenDate:index===6?expenses:index===7?scope:typeof init==='function'?init():init;return[value,()=>{}];},
    useEffect: () => {}, useCallback: fn => fn,
    useMemo: fn => { const value = fn(); if (value?.stats && value?.expensesBreakdown) result = value; return value; }, createElement: () => null,
  };
  const modules = {
    react, 'date-fns': dates, '@/utils/reporting':reportingExports,
    '@/contexts/AppointmentsContext': { useAppointments: () => ({ appointments }) },
    '@/contexts/TallyContext': { useTally: () => ({ tallyItems: transactions }) },
    '@/contexts/StoreContext': { useStore: () => ({ orders }) },
    '@/contexts/PurchasesContext': { usePurchases: () => ({ purchases }) },
    '@/contexts/StaffContext': { useStaff: () => ({ employees: [] }) },
    '@/contexts/ServicesContext': { useServices: () => ({ services: [] }) },
    '@/contexts/CustomersContext': { useCustomers: () => ({ customers: [] }) },
    '@/contexts/InventoryContext': { useInventory: () => ({ items: [] }) },
    '@/services/salonDataService': { getActiveShopIdSync: () => branch },
  };
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: name => modules[name] || new Proxy({}, { get: () => () => null }),
  });
  exports.DownloadDataTab();
  return {...result.stats,expenses:result.expensesBreakdown,schedule:result.dailySchedule,analytics:result.analytics,purchases:result.purchases};
}
const paid = { id: 'paid', date, shopId: '1', paymentStatus: 'completed', totalCost: 230, services: [] };
const order = { id: 'order', shopId: 1, orderDate: date, paymentCollectedAt:date+'T06:00:00Z', totalAmount: 390, paymentStatus: 'pending', orderStatus: 'pending' };
const unpaidAppointment = { id: 'unpaid', date, shopId: '1', status: 'completed', paymentStatus: 'pending', total: 620, serviceIds: [] };
for (const monthly of [false, true]) {
  const input = { monthly, transactions: [paid], orders: [order], appointments: [unpaidAppointment] };
  assert.equal(report(input).totalRevenue, 230, 'Unpaid orders and completed-but-unpaid appointments add no revenue');
  assert.equal(report({ ...input, orders: [{ ...order, paymentStatus: 'completed' }] }).totalRevenue, 620);
  assert.equal(report({ ...input, orders: [{ ...order, paymentStatus: 'completed', orderStatus: 'cancelled' }] }).totalRevenue, 230);
  assert.equal(report({ ...input, branch: 2 }).totalRevenue, 0, 'Other branch revenue is excluded');
  assert.equal(report({ monthly }).totalRevenue, 0, 'Empty branch has zero revenue');
  assert.equal(report({ ...input, transactions: [{ ...paid, paymentStatus: 'pending' }] }).totalRevenue, 0);
  assert.equal(report({ ...input, orders: [{ ...order, shopId: undefined, paymentStatus: 'completed' }] }).totalRevenue, 230, 'Unscoped cached orders are excluded');
  assert.equal(report({ ...input, transactions: [{ ...paid, date: '2000-01-01' }], orders: [] }).totalRevenue, 0);
}
console.log('Download revenue checks passed: 16/16 (daily and monthly).');

const reportYear=String(new Date().getFullYear());
assert.equal(report({yearly:true,transactions:[paid]}).totalRevenue,230,'Yearly mode includes paid receipts from the selected year');
assert.equal(report({yearly:true,transactions:[{...paid,date:'2000-01-01'}]}).totalRevenue,0,'Yearly mode excludes receipts outside the selected year');
assert.equal(report({yearly:true,expenses:[{id:'annual',expense_type:'rent',amount:500,expense_date:reportYear+'-03-01',reference_id:'r'}]}).expenses.totalExpenses,500,'Yearly mode aggregates recorded expenses across the selected year');

const r=reportingExports;
let checks=16;const check=value=>{assert.ok(value);checks++;};
check(r.businessDay('2026-10-29T18:30:00Z')==='2026-10-30');
check(r.businessDay('2026-10-29T18:29:59Z')==='2026-10-29');
check(r.businessDay('2024-02-29')==='2024-02-29');check(r.businessDay('2025-02-29')==='');check(r.businessDay('2026-10-29T12:00:00')==='');
const monthInput={transactions:[{...paid,date:'2000-01-01',paymentDate:date}],orders:[{...order,orderDate:'2000-01-01',paymentStatus:'completed'}]};
check(report(monthInput).totalRevenue===620);check(report(monthInput).averageTransactionValue===310);check(report(monthInput).totalTransactions===2);
check(report({transactions:[{...paid,shopId:undefined}]}).totalRevenue===0);
check(report({orders:[{...order,paymentStatus:'completed',paymentCollectedAt:null}]}).totalRevenue===0);
check(report({transactions:[{...paid,paymentStatus:'pending'}]}).totalTransactions===0);
const allocation=r.allocateServices({totalCost:100,services:[{name:'A',price:100},{name:'B',price:200}]});check(allocation.reduce((sum,line)=>sum+Math.round(line.revenue*100),0)===10000);check(allocation[0].revenue===33.33&&allocation[1].revenue===66.67);
check(r.allocateServices({totalCost:50,services:[]})[0].revenue===50);
const customers=[{id:'a',shopId:'1',createdAt:date+'T06:00:00Z',lastVisit:date,visitCount:100,phone:'9876543210'},{id:'b',shopId:'1',createdAt:'2020-01-01T00:00:00Z',lastVisit:date,visitCount:100},{id:'c',shopId:'2',createdAt:date,phone:'9876543210'},{id:'unscoped',createdAt:date}];
const visits=[{id:'1',shopId:'1',customerId:'a',status:'completed',date:'2026-01-01'},{id:'2',shopId:'1',customerId:'a',status:'completed',date:'2026-01-11'},{id:'3',shopId:'1',customerId:'b',status:'cancelled',date:'2026-01-02'},{id:'4',shopId:'2',customerId:'b',status:'completed',date:'2026-01-03'}];
const metrics=r.customerMetrics(customers,visits,1,date);check(metrics.total===2&&metrics.newCustomers===1);check(metrics.returning===1&&metrics.visited===1&&metrics.retention===100);check(metrics.averageInterval===10);
check(r.customerMetrics(customers,[],1,date).retention===0);check(r.customerMetrics(customers,[],1,date).averageInterval===null);
check(matchingExports.findMatchingCustomer({shopId:1,customerId:'c',phone:'9876543210'},customers)?.id==='a');
check(matchingExports.findMatchingCustomer({shopId:3,phone:'9876543210'},customers)===null);
check(matchingExports.buildCustomerLookupIndex(customers,1).byId.has('unscoped')===false);
const expenseRows=[{id:'e',expense_type:'material',amount:12.34,expense_date:date,reference_id:'x'},{id:'m',expense_type:'misc',amount:20,expense_date:'2000-01-01',reference_id:'x'}];
check(report({expenses:expenseRows}).expenses.totalExpenses===12.34);
check(report({expenses:expenseRows}).expenses.materialCost===12.34);
check(report({expenses:[{...expenseRows[0],expense_date:'2000-01-01'}]}).expenses.totalExpenses===0);
check(report({appointments:[{id:'cross',shopId:'2',date,status:'completed',time:'10:00',serviceIds:[]}]}).schedule.every(slot=>slot.appointments.length===0));
check(report({transactions:[{...paid,totalCost:50,services:[{name:'Cut',price:200}]}]}).analytics.serviceRevenue[0].revenue===50);
const purchase={id:'purchase',shopId:1,purchaseDate:date,invoiceNumber:'INV-1',supplierName:'Supplier',items:[],totalAmount:100,paidAmount:40,balanceAmount:60,paymentStatus:'Partially Paid',paymentMode:'Cash'};
check(report({purchases:[purchase]}).purchases.length===1);
check(report({branch:2,purchases:[purchase]}).purchases.length===0);
check(report({purchases:[{...purchase,purchaseDate:'2000-01-01'}]}).purchases.length===0);
check(r.csvRow(['A,"B']).includes('""'));check(r.csvRow(['=1+1']).charCodeAt(1)===39);
const midnight=r.businessCalendarDate(new Date('2026-10-29T18:30:00Z'));check(dates.format(midnight,'yyyy-MM-dd')==='2026-10-30');
console.log('Phase 4 reporting and customer checks passed:',checks);
