import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function module(name,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:path=>deps[path]});return exports;}
const matching=module('utils/customerMatching.ts');const reporting=module('utils/reporting.ts',{'@/utils/customerMatching':matching});
const customers=Array.from({length:20000},(_,i)=>({id:'customer-'+i,shopId:'1',createdAt:'2020-01-01',phone:String(9000000000+i)}));
const appointments=Array.from({length:100000},(_,i)=>({id:'visit-'+i,shopId:'1',customerId:customers[i%customers.length].id,status:'completed',date:'2026-01-'+String(Math.floor(i/customers.length)+1).padStart(2,'0')}));
const start=performance.now();const result=reporting.customerMetrics(customers,appointments,1,'2026-12-31');const milliseconds=performance.now()-start;
assert.equal(result.total,20000);assert.equal(result.returning,20000);assert.equal(result.retention,100);assert.ok(milliseconds<10000,`100k-visit aggregation exceeded the 10-second local guard (${milliseconds.toFixed(0)} ms)`);
console.log(JSON.stringify({customers:20000,appointments:100000,aggregationMilliseconds:Math.round(milliseconds),budgetMilliseconds:10000,note:'Local computation only; not a browser, database or low-end-device benchmark.'}));
