import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const id='11111111-1111-4111-8111-111111111111';
const isUuid=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value);
let count=0;
for(const [file,name,reset,collection,active] of [
 ['HeroBannersContext.tsx','HeroBannersProvider','resetToDefaults','banners','activeBanners'],
 ['HomepageContentContext.tsx','HomepageContentProvider','resetPromotionsToDefaults','promotionalBanners','activePromotionalBanners'],
 ['HomepageContentContext.tsx','HomepageContentProvider','resetSpacesToDefaults','salonSpaces','activeSalonSpaces']]){
 let cursor=0,value,response;const state=[];
 const React={createContext:()=>({Provider:'provider'}),createElement:(_,props)=>{value=props.value;},useState:initial=>{const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];},useMemo:fn=>fn(),useEffect:()=>{}};
 const mocks={react:React,'@/services/realtimeRefresh':{subscribeTableRefresh:()=>()=>{}},'@/lib/supabase':{isSupabaseConfigured:true,supabase:{rpc:async()=>response,from:()=>({select:()=>({eq:()=>({single:async()=>({data:{items:[]},error:null})})})})}},'@/services/salonDataService':{isUuid,createId:()=>id,reportPersistenceError:()=>{}},'@/services/cloudinaryUrl':{requireSalonCloudinaryUrl:()=>{}}};
 const exports={};new Function('exports','require','localStorage',ts.transpileModule(fs.readFileSync(new URL('../src/contexts/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2020}}).outputText)(exports,key=>{if(!(key in mocks))throw Error('Unexpected import '+key);return mocks[key];},{getItem:()=>null,setItem:()=>{}});
 const render=()=>{cursor=0;exports[name]({children:null});};render();
 assert.equal(value[collection].length,0);count++;
 response={data:[{id,title:'Saved',image_url:'https://example.test/image.jpg',is_active:true}],error:null};
 await value[reset]();render();assert.equal(value[collection][0].id,id);count++;
 response={data:null,error:{message:'Write rejected'}};await assert.rejects(()=>value[reset](),/Write rejected/);render();assert.equal(value[collection][0].id,id);count++;
 response={data:[{id:'preview-id'}],error:null};await assert.rejects(()=>value[reset](),/confirmation/i);render();assert.equal(value[collection][0].id,id);count++;
 response={data:[],error:null};await value[reset]();render();assert.equal(value[active].length,0);count++;
}
console.log('Homepage reset persistence checks passed:',count,'(mocked writes; no live content changed).');
