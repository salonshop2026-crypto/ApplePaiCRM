import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const read=file=>fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
let checks=0;
const check=value=>{assert.ok(value);checks++;};
const rejected=async(fn,pattern)=>{await assert.rejects(fn,pattern);checks++;};
const flush=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
function harness(kind){
  let cursor=0,value,branch=1,listener,ids=0,fail=false,delay=null;
  const states=[],effects=[],queue=[],calls=[],queries=[],errors=[];
  const invoices=[{id:'invoice',shop_id:1,invoice_number:'ONE',supplier_name:'Supplier',items:[],total_amount:100,paid_amount:0,balance_amount:100,stock_version:4,stock_review_required:false}];
  const inventory=[{id:'material',shop_id:1,name:'Shampoo',stock:10,in_use_stock:0,unit:'ml',stock_version:3,stock_review_required:false}];
  const react={createContext:()=>({Provider:'provider'}),createElement:(_,props)=>{value=props.value;},
    useState:initial=>{const index=cursor++;if(!(index in states))states[index]=typeof initial==='function'?initial():initial;return[states[index],next=>{states[index]=typeof next==='function'?next(states[index]):next;}];},
    useRef:initial=>{const index=cursor++;if(!(index in states))states[index]={current:initial};return states[index];},
    useCallback:(fn,deps)=>{const index=cursor++;if(!states[index]||deps.some((dep,i)=>dep!==states[index].deps[i]))states[index]={deps,fn};return states[index].fn;},
    useEffect:(fn,deps)=>{const index=cursor++;if(!effects[index]||deps.some((dep,i)=>dep!==effects[index].deps[i])){effects[index]?.cleanup?.();queue.push(()=>{effects[index]={deps,cleanup:fn()};});}},
  };
  const database={from:table=>{const filters=[];queries.push({table,filters});const query={select:()=>query,eq:(key,value)=>{filters.push([key,value]);return query;},is:()=>query,limit:()=>query,order:()=>query,
    then:(resolve,reject)=>Promise.resolve({data:(table==='purchases'?invoices:table==='inventory_items'?inventory:[]).filter(row=>filters.every(([key,val])=>key==='is_archived'||row[key]===val)),error:null}).then(resolve,reject)};return query;},
    channel:()=>{const channel={on:()=>channel,subscribe:()=>channel};return channel;},removeChannel:async()=>{}};
  const exports={};
  vm.runInNewContext(compile(read('contexts/'+kind+'Context.tsx')),{exports,console,Map,Number,JSON,Promise,setInterval:()=>0,clearInterval:()=>{},window:{addEventListener:()=>{},removeEventListener:()=>{}},document:{visibilityState:'visible'},require:name=>{
    if(name==='@/services/browserCache')return{writeBrowserCache:()=>true};
    if(name==='@/services/paginatedRead')return{readAllRows:async query=>await query};
    if(name==='react')return react;
    if(name==='@/lib/supabase')return{supabase:database,isSupabaseConfigured:true};
    if(name==='@/contexts/AppointmentsContext')return{useAppointments:()=>({appointments:[{id:'appointment',materialsRevision:7}]})};
    if(name==='@/services/inventoryOperations')return{saveInventoryOperation:async(shop,action,payload,request)=>{calls.push({shop,action,payload,request});if(fail)throw new Error('Lost response');if(delay)await delay;return action.startsWith('purchase_')||action==='review_purchase'?{purchase:{...invoices[0],shop_id:shop,id:payload.purchaseId||request}}:action==='usage'?{materials:payload.items}:action==='transfer'?{success:true}:{item:{...inventory[0],shop_id:shop,id:request}};}};
    return{createId:()=>`request-${++ids}`,getActiveShopIdSync:()=>branch,subscribeToActiveShop:fn=>{listener=fn;return()=>{};},reportPersistenceError:(_,error)=>errors.push(error)};
  }});
  const render=()=>{cursor=0;exports[kind+'Provider']({children:null});queue.splice(0).forEach(fn=>fn());};
  return{render,get value(){return value;},calls,queries,errors,invoices,inventory,set fail(value){fail=value;},set delay(value){delay=value;},switchBranch:next=>{branch=next;listener(next);render();}};
}
const h=harness('Purchases');h.render();await flush();h.render();check(h.value.purchases.length===1);
h.fail=true;
await rejected(()=>h.value.recordPayment('invoice',20,'Cash'),/Lost response/);h.render();check(h.value.purchases[0].paidAmount===0);
await rejected(()=>h.value.recordPayment('invoice',20,'Cash'),/Lost response/);check(h.calls[0].request===h.calls[1].request);check(h.calls[0].payload.expectedVersion===4);
h.fail=false;await h.value.recordPayment('invoice',20,'Cash','',{requestId:'captured',expectedVersion:2});check(h.calls.at(-1).payload.expectedVersion===2&&h.calls.at(-1).request==='captured');
await rejected(()=>h.value.updatePurchase('invoice',{inventoryReceivedAt:'fake'}),/payment or receipt-review/);
const before=h.calls.length;await rejected(()=>h.value.updatePurchase('invoice',{paidAmount:20}),/payment or receipt-review/);check(h.calls.length===before);
h.switchBranch(2);check(h.value.purchases.length===0);await flush();h.render();check(h.value.purchases.length===0);
await h.value.addPurchase({invoiceNumber:'TWO',supplierName:'Supplier',supplierPhone:'',purchaseDate:'2026-10-29',items:[],totalAmount:100,paidAmount:0,paymentMode:'Cash',paymentHistory:[]},{requestId:'branch-two'});check(h.calls.at(-1).shop===2&&h.calls.at(-1).action==='purchase_create');
// A branch-one response arriving after navigation cannot populate branch two.
const late=harness('Purchases');late.render();await flush();late.render();let release;late.delay=new Promise(resolve=>{release=resolve;});const pending=late.value.recordPayment('invoice',20,'Cash');late.switchBranch(2);release();await pending;await flush();late.render();check(late.value.purchases.length===0);
const i=harness('Inventory');i.render();await flush();i.render();check(i.value.items[0].stock===10);
i.fail=true;await rejected(()=>i.value.moveToInUse('material',2),/Lost response/);i.render();check(i.value.items[0].stock===10&&i.value.inUseRecords.length===0);
await rejected(()=>i.value.moveToInUse('material',2),/Lost response/);check(i.calls[0].request===i.calls[1].request&&i.calls[0].payload.expectedVersion===3);
i.fail=false;await i.value.recordAppointmentMaterialUsage('appointment',[{materialId:'material',quantity:0.25,source:'in_use'}],[],'Stylist',{requestId:'usage',expectedVersion:5});check(i.calls.at(-1).payload.expectedVersion===5&&i.calls.at(-1).payload.items[0].quantity===0.25);
await i.value.reverseAppointmentMaterialUsage('appointment',[],'Stylist',{requestId:'clear',expectedVersion:7});check(i.calls.at(-1).action==='usage'&&i.calls.at(-1).payload.items.length===0);
i.switchBranch(2);check(i.value.items.length===0&&i.value.inUseRecords.length===0);await flush();i.render();check(i.value.items.length===0);
check(i.queries.filter(q=>q.table==='inventory_items').every(q=>q.filters.some(([key])=>key==='shop_id')));
// Execute the actual service to verify that failed / malformed confirmations emit no success event.
let configured=true,rpcResult={data:null,error:null};const rpcCalls=[],events=[];const exports={};
vm.runInNewContext(compile(read('services/inventoryOperations.ts')),{exports,Number,Array,Error,window:{dispatchEvent:event=>events.push(event)},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},require:()=>({get isSupabaseConfigured(){return configured;},supabase:{rpc:async(name,args)=>{rpcCalls.push({name,args});return rpcResult;}}})});
const save=exports.saveInventoryOperation;
configured=false;await rejected(()=>save(1,'transfer',{},'id'),/database connection/);check(rpcCalls.length===0);configured=true;
await rejected(()=>save(0,'transfer',{},'id'),/assigned branch/);
rpcResult={data:null,error:{message:'Connection failed'}};await rejected(()=>save(1,'transfer',{},'id'),/Connection failed/);check(events.length===0);
for(const data of [null,[],{},{purchase:null}]){rpcResult={data,error:null};await rejected(()=>save(1,'purchase_create',{},'id'),/incomplete/);}check(events.length===0);
rpcResult={data:{materials:[]},error:null};await save(2,'usage',{expectedVersion:7},'same-id');check(rpcCalls.at(-1).args.p_shop_id===2&&rpcCalls.at(-1).args.p_request_id==='same-id');check(events.map(event=>event.type).join(',')==='saloniq_inventory_committed,saloniq_appointment_updated');
check(/managerHref: "\/manager\/purchases"/.test(read('components/Layout.tsx')));check(read('App.tsx').includes('path="/manager/purchases"'));
console.log('Inventory frontend checks passed:',checks);
