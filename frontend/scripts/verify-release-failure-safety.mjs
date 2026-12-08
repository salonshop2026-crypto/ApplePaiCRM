import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');let checks=0;
function buildEnv(values){return spawnSync(process.execPath,['scripts/verify-build-environment.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,...values},encoding:'utf8'});}
const key=role=>'header.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.signature';
for(const values of [{VITE_SUPABASE_URL:'',VITE_SUPABASE_ANON_KEY:''},{VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:key('service_role')},{VITE_SUPABASE_URL:'http://example.test',VITE_SUPABASE_ANON_KEY:key('anon')},{VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:'sb_secret_forbidden'}]){const result=buildEnv(values);assert.notEqual(result.status,0);checks++;}
assert.equal(buildEnv({VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:key('anon')}).status,0);checks++;
const code=ts.transpileModule(fs.readFileSync(new URL('../src/lib/supabase.ts',import.meta.url),'utf8').replaceAll('import.meta.env','TEST_ENV'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;const exports={};
vm.runInNewContext(code,{exports,TEST_ENV:{},console:{warn:()=>{}},require:name=>name==='@/lib/portalAuthStorage'?{getPortalAuthScope:()=> 'public'}:{createClient:()=>({})}});
assert.ok((await exports.supabase.from('appointments').insert({})).error);checks++;
assert.ok((await exports.supabase.rpc('anything')).error);checks++;
assert.ok((await exports.supabase.auth.signInWithPassword({})).error);checks++;
assert.ok((await exports.supabase.storage.from('anything').upload('x',{})).error);checks++;
const react={Component:class{constructor(props){this.props=props;}},createElement:(type,props,...children)=>({type,props:props||{},children})};const boundaryExports={};let reloads=0;
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/components/RouteErrorBoundary.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2020}}).outputText,{exports:boundaryExports,require:()=>react,window:{location:{reload:()=>reloads++}},console});
const Boundary=boundaryExports.RouteErrorBoundary,boundary=new Boundary({children:'working'});assert.equal(boundary.render(),'working');checks++;boundary.state=Boundary.getDerivedStateFromError();const fallback=boundary.render();assert.equal(reloads,0);checks++;function find(node){if(node?.type==='button')return node;for(const child of node?.children||[]){const result=find(child);if(result)return result;}}find(fallback).props.onClick();assert.equal(reloads,1);checks++;
console.log('Release failure-safety checks passed:',checks);
