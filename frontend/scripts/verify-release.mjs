import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,process.env.RELEASE_CHECK_DIR||'.release-check'),buildDir=path.join(out,'build');
if(!out.startsWith(root+path.sep))throw new Error('Release reports must remain inside frontend');
fs.mkdirSync(out,{recursive:true});
const lock=path.join(out,'run.lock');
if(fs.existsSync(lock)){const previous=Number(fs.readFileSync(lock,'utf8'));let alive=false;try{process.kill(previous,0);alive=true;}catch(error){if(error.code!=='ESRCH')throw error;}if(alive)throw new Error('Another release check is already running');fs.unlinkSync(lock);}
fs.writeFileSync(lock,String(process.pid),{flag:'wx'});
process.on('exit',()=>{try{if(fs.readFileSync(lock,'utf8')===String(process.pid))fs.unlinkSync(lock);}catch{/* Retain the verification report even if cleanup fails. */}});
const fixtureKey='fixture.'+Buffer.from(JSON.stringify({role:'anon'})).toString('base64url')+'.fixture';
// Static test bundle only: no production credentials and never a deployment artifact.
const env={...process.env,RELEASE_DIST_DIR:buildDir,RELEASE_FIXTURE_BUILD:'1',VITE_API_URL:'/api',VITE_SUPABASE_URL:'https://release-fixture.supabase.co',VITE_SUPABASE_ANON_KEY:fixtureKey};
const results=[];let failed=false;
async function run(name,args){
  const start=Date.now(),log=path.join(out,name+'.log'),stream=fs.createWriteStream(log);
  console.log('Checking '+name+'…');
  const status=await new Promise(resolve=>{
    const child=spawn(process.execPath,args,{cwd:root,env,stdio:['ignore','pipe','pipe']});
    child.stdout.pipe(stream,{end:false});child.stderr.pipe(stream,{end:false});
    const timer=setTimeout(()=>child.kill(),600000);
    child.on('error',error=>{stream.write(error.message);resolve(-1);});
    child.on('close',code=>{clearTimeout(timer);resolve(code??-1);});
  });
  stream.end();results.push({name,status,milliseconds:Date.now()-start,log:path.relative(root,log)});
  console.log((status===0?'PASS ':'FAIL ')+name);if(status!==0)failed=true;return status===0;
}
await run('types',['node_modules/typescript/bin/tsc','--noEmit','--incremental','false']);
await run('api-types',['node_modules/typescript/bin/tsc','--project','tsconfig.api.json','--noEmit','--incremental','false']);
await run('lint',['node_modules/eslint/bin/eslint.js','src']);
const built=await run('build-env',['scripts/verify-build-environment.mjs'])&&await run('build',['node_modules/vite/bin/vite.js','build','--outDir',buildDir]);
if(built){await run('role-html',['scripts/generate-role-htmls.mjs']);await run('bundle-safety',['scripts/verify-production-safety.mjs']);await run('bundle-budget',['scripts/verify-bundle-budget.mjs']);}
const tests=JSON.parse(fs.readFileSync(new URL('./release-tests.json',import.meta.url),'utf8'));
for(const file of tests)await run(file.replace('.mjs',''),['scripts/'+file]);
const summary={createdAt:new Date().toISOString(),fixtureBuild:true,productionReady:false,note:'Local checks only. Staging roles, real concurrent connections, devices, migrations and live media inventory remain separate release gates.',passed:results.filter(r=>r.status===0).length,failed:results.filter(r=>r.status!==0).length,results};
fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(summary,null,2));
console.log(`Release verification: ${summary.passed} passed, ${summary.failed} failed. Report: .release-check/results.json`);process.exitCode=failed?1:0;
