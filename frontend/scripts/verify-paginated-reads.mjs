import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/services/paginatedRead.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
let calls=0;const rows=Array.from({length:2501},(_,id)=>({id}));const result=await exports.readAllRows({range:async(from,to)=>{calls++;return{data:rows.slice(from,Math.min(to+1,from+200)),error:null,count:rows.length};}});
assert.equal(result.data.length,2501);assert.equal(result.data.at(-1).id,2500);assert.equal(calls,13);
assert.ok((await exports.readAllRows({range:async()=>({data:null,error:{message:'Offline'}})})).error);
assert.ok((await exports.readAllRows({range:async()=>({data:[],error:null,count:100})})).error);
assert.equal((await exports.readAllRows({range:async()=>({data:[],error:null,count:0})})).data.length,0);
console.log('Pagination checks passed: all 2,501 records despite a 200-row server cap; errors and incomplete history fail closed.');

const cacheExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/services/browserCache.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:cacheExports,localStorage:{setItem:()=>{throw new Error('Quota exceeded');}}});assert.equal(cacheExports.writeBrowserCache('saloniq_history','large'),false);console.log('Cache quota failure is isolated from database saves.');
